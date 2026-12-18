import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createInvestigationRecord,
  deleteUserEvidenceItem,
  deleteUserInvestigation,
  getInvestigationDetail,
  getUserDashboardData,
  getUserEvidenceItemById,
  insertEvidenceItemWithFindings,
  logUserActivity,
  replaceCrossModalCorrelations,
  updateInvestigationSynthesis,
} from './src/db/investigations.ts';
import { updateUserSettings } from './src/db/users.ts';
import {
  buildUserStoragePath,
  createSignedFileUrl,
  downloadFromAppFiles,
  isStorageObjectPath,
  removeFromAppFiles,
  uploadToAppFiles,
} from './src/lib/supabaseStorage.ts';
import { AuthRequest, requireAuth } from './src/middleware/auth.ts';
import type { EvidenceModality } from './src/types/forensics.ts';
import { analyzeAudioEvidence, AudioAcousticFeatures } from './src/services/analyzers/audioForensics.ts';
import { correlateInvestigationEvidence } from './src/services/analyzers/crossModalCorrelator.ts';
import { compareRealVsSuspiciousImages } from './src/services/analyzers/imageComparison.ts';
import { analyzeImageEvidence } from './src/services/analyzers/imageForensics.ts';
import { analyzeTextEvidence } from './src/services/analyzers/textForensics.ts';
import { analyzeVideoEvidence, VideoKeyframeInput } from './src/services/analyzers/videoForensics.ts';
import { getDetectionSystemStatus } from './src/services/signal/modelRegistry.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOADS_ROOT = path.resolve(__dirname, 'uploads');
const EVIDENCE_DIR = path.join(UPLOADS_ROOT, 'evidence');
const ELA_DIR = path.join(UPLOADS_ROOT, 'ela');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(ELA_DIR, { recursive: true });

const ALLOWED_EXTENSIONS: Record<string, EvidenceModality> = {
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.webp': 'image',
  '.mp4': 'video',
  '.mov': 'video',
  '.avi': 'video',
  '.mp3': 'audio',
  '.wav': 'audio',
  '.m4a': 'audio',
  '.txt': 'text',
  '.pdf': 'text',
  '.docx': 'text',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 60 * 1024 * 1024, // 60 MB max per file
    files: 12,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS[ext]) {
      cb(
        new Error(
          `Unsupported file format "${ext || file.mimetype}". Supported: JPG, JPEG, PNG, WEBP, MP4, MOV, AVI, MP3, WAV, M4A, TXT, PDF, DOCX.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  const PORT =
    process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;

  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Serve preserved evidence artifacts and ELA heatmaps
  app.use('/uploads', express.static(UPLOADS_ROOT));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'TruthLens Forensics API' });
  });

  // Short-lived in-memory OAuth callback relay for iframe popups when COOP or storage partitioning severs window.opener/localStorage
  const oauthRelayStore = new Map<string, { search: string; hash: string; createdAt: number }>();
  const OAUTH_RELAY_TTL_MS = 2 * 60 * 1000;
  const isValidRelayId = (val: unknown): val is string =>
    typeof val === 'string' && /^[a-zA-Z0-9_-]{12,64}$/.test(val);
  const sweepOAuthRelayStore = () => {
    const cutoff = Date.now() - OAUTH_RELAY_TTL_MS;
    for (const [key, entry] of oauthRelayStore.entries()) {
      if (entry.createdAt < cutoff) {
        oauthRelayStore.delete(key);
      }
    }
  };
  const readCookie = (cookieHeader: string | undefined, name: string): string | null => {
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx < 0) continue;
      if (part.slice(0, idx).trim() === name) {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
    return null;
  };

  app.post('/api/auth/oauth-relay', (req, res) => {
    sweepOAuthRelayStore();
    const { relayId, search, hash } = req.body ?? {};
    if (!isValidRelayId(relayId)) {
      return res.status(400).json({ error: 'Invalid relay ID.' });
    }
    oauthRelayStore.set(relayId, {
      search: typeof search === 'string' ? search.slice(0, 4096) : '',
      hash: typeof hash === 'string' ? hash.slice(0, 4096) : '',
      createdAt: Date.now(),
    });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true });
  });

  app.get('/api/auth/oauth-relay/:relayId', (req, res) => {
    sweepOAuthRelayStore();
    const { relayId } = req.params;
    if (!isValidRelayId(relayId)) {
      return res.status(400).json({ error: 'Invalid relay ID.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const entry = oauthRelayStore.get(relayId);
    if (!entry) {
      return res.json({ ready: false });
    }
    oauthRelayStore.delete(relayId);
    return res.json({
      ready: true,
      search: entry.search,
      hash: entry.hash,
    });
  });

  // Honest detection engines, weights, and dataset availability status
  app.get('/api/models/status', requireAuth, (_req: AuthRequest, res) => {
    res.json(getDetectionSystemStatus());
  });

  // Current authenticated analyst profile & settings
  app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.dbUser });
  });

  app.patch('/api/me/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const sb = req.supabaseClient!;
      const {
        displayName,
        analystOrganization,
        defaultConfidenceThreshold,
        includeLimitationsInExports,
      } = req.body ?? {};

      const updated = await updateUserSettings(sb, dbUser.uid, {
        ...(typeof displayName === 'string' ? { displayName: displayName.trim() } : {}),
        ...(typeof analystOrganization === 'string'
          ? { analystOrganization: analystOrganization.trim() || 'Independent Forensic Unit' }
          : {}),
        ...(typeof defaultConfidenceThreshold === 'number'
          ? { defaultConfidenceThreshold: Math.max(20, Math.min(95, Math.round(defaultConfidenceThreshold))) }
          : {}),
        ...(typeof includeLimitationsInExports === 'boolean'
          ? { includeLimitationsInExports }
          : {}),
      });

      await logUserActivity(sb, {
        userId: dbUser.uid,
        actionType: 'settings_updated',
        description: 'Updated forensic workspace preferences and reporting thresholds.',
      });

      res.json({ user: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to update settings.' });
    }
  });

  // Dashboard metrics, investigation history, evidence index, and activity logs
  app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      const data = await getUserDashboardData(req.supabaseClient!, req.dbUser!.uid);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to load dashboard.' });
    }
  });

  // Single investigation detail
  app.get('/api/investigations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'Invalid investigation ID.' });
      }
      const detail = await getInvestigationDetail(req.supabaseClient!, req.dbUser!.uid, id);
      if (!detail) {
        return res.status(404).json({ error: 'Investigation not found.' });
      }
      res.json({ investigation: detail });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to load investigation.' });
    }
  });

  // Update investigation title or description
  app.patch('/api/investigations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'Invalid investigation ID.' });
      }
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : undefined;
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : undefined;

      const updated = await updateInvestigationSynthesis(req.supabaseClient!, req.dbUser!.uid, id, {
        ...(title ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
      });
      if (!updated) {
        return res.status(404).json({ error: 'Investigation not found.' });
      }
      const detail = await getInvestigationDetail(req.supabaseClient!, req.dbUser!.uid, id);
      res.json({ investigation: detail });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to update investigation.' });
    }
  });

  // Delete investigation
  app.delete('/api/investigations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'Invalid investigation ID.' });
      }
      const deleted = await deleteUserInvestigation(req.supabaseClient!, req.dbUser!.uid, id);
      if (!deleted) {
        return res.status(404).json({ error: 'Investigation not found.' });
      }
      res.json({ deletedId: deleted.id });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to delete investigation.' });
    }
  });

  // Delete a single evidence item and its Supabase Storage files
  app.delete('/api/evidence/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'Invalid evidence ID.' });
      }
      const deleted = await deleteUserEvidenceItem(req.supabaseClient!, req.dbUser!.uid, id);
      if (!deleted) {
        return res.status(404).json({ error: 'Evidence item not found.' });
      }
      res.json({ deletedId: deleted.id });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to delete evidence item.' });
    }
  });

  // Log PDF export
  app.post('/api/investigations/:id/log-export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const sb = req.supabaseClient!;
      const detail = Number.isFinite(id)
        ? await getInvestigationDetail(sb, req.dbUser!.uid, id)
        : null;
      if (!detail) {
        return res.status(404).json({ error: 'Investigation not found.' });
      }
      await logUserActivity(sb, {
        userId: req.dbUser!.uid,
        investigationId: detail.id,
        actionType: 'report_exported',
        description: `Exported forensic PDF dossier for ${detail.caseCode} (${detail.title}).`,
      });
      res.json({ ok: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to log report export.' });
    }
  });

  // Re-run cross-modal correlation on existing investigation
  app.post('/api/investigations/:id/correlate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const sb = req.supabaseClient!;
      const detail = Number.isFinite(id)
        ? await getInvestigationDetail(sb, req.dbUser!.uid, id)
        : null;
      if (!detail) {
        return res.status(404).json({ error: 'Investigation not found.' });
      }

      const synthesis = await correlateInvestigationEvidence({
        title: detail.title,
        description: detail.description,
        items: detail.evidenceItems.map((e) => ({
          id: e.id,
          modality: e.modality,
          filename: e.filename,
          classification: e.classification,
          confidence: e.confidence,
          technicalSummary: e.technicalSummary,
          extractedText: e.extractedText,
          metadataJson: e.metadataJson,
        })),
      });

      await replaceCrossModalCorrelations(sb, req.dbUser!.uid, detail.id, synthesis.correlations);
      await updateInvestigationSynthesis(sb, req.dbUser!.uid, detail.id, {
        overallAssessment: synthesis.overallAssessment,
        overallConfidence: synthesis.overallConfidence,
        summary: synthesis.summary,
        limitations: synthesis.limitations,
        recommendations: synthesis.recommendations,
      });

      await logUserActivity(sb, {
        userId: req.dbUser!.uid,
        investigationId: detail.id,
        actionType: 'analysis_completed',
        description: `Re-ran cross-modal correlation on ${detail.caseCode}.`,
      });

      const updated = await getInvestigationDetail(sb, req.dbUser!.uid, detail.id);
      res.json({ investigation: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Cross-modal correlation failed.' });
    }
  });

  // Compare a known Real Reference photo against a Suspicious photo
  app.post(
    '/api/images/compare',
    requireAuth,
    (req: AuthRequest, res, next) => {
      upload.fields([
        { name: 'realImage', maxCount: 1 },
        { name: 'suspiciousImage', maxCount: 1 },
      ])(req, res, (err: any) => {
        if (err) {
          return res.status(400).json({ error: err.message || 'Invalid image upload.' });
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      try {
        const dbUser = req.dbUser!;
        const sb = req.supabaseClient!;
        const filesMap = (req.files as Record<string, Express.Multer.File[]>) ?? {};
        const realUpload = filesMap.realImage?.[0];
        const suspiciousUpload = filesMap.suspiciousImage?.[0];
        const realEvidenceId = Number(req.body?.realEvidenceId || 0);
        const suspiciousEvidenceId = Number(req.body?.suspiciousEvidenceId || 0);
        const notes = String(req.body?.notes || '').trim();
        const comparisonId = `cmp-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

        const resolveImageSource = async (
          uploaded: Express.Multer.File | undefined,
          evidenceId: number,
          roleLabel: string
        ): Promise<{ buffer: Buffer; filename: string; mimeType: string; previewUrl: string }> => {
          if (uploaded) {
            const ext = path.extname(uploaded.originalname).toLowerCase();
            if (ALLOWED_EXTENSIONS[ext] !== 'image') {
              throw new Error(`${roleLabel} must be an image (JPG, PNG, or WEBP).`);
            }
            const storageKey = buildUserStoragePath({
              userId: dbUser.uid,
              featureName: 'comparisons',
              itemId: comparisonId,
              extension: ext,
            });
            const savedPath = await uploadToAppFiles(sb, storageKey, uploaded.buffer, uploaded.mimetype);
            const signedPreviewUrl = await createSignedFileUrl(sb, savedPath);
            return {
              buffer: uploaded.buffer,
              filename: uploaded.originalname,
              mimeType: uploaded.mimetype,
              previewUrl: signedPreviewUrl,
            };
          }

          if (Number.isFinite(evidenceId) && evidenceId > 0) {
            const item = await getUserEvidenceItemById(sb, dbUser.uid, evidenceId);
            if (!item || item.modality !== 'image') {
              throw new Error(`Selected ${roleLabel} could not be found in your saved checks.`);
            }
            const rawStoragePath: string = item.storagePath;
            if (isStorageObjectPath(rawStoragePath)) {
              const [buffer, signedPreviewUrl] = await Promise.all([
                downloadFromAppFiles(sb, rawStoragePath),
                createSignedFileUrl(sb, rawStoragePath),
              ]);
              return {
                buffer,
                filename: item.filename,
                mimeType: item.mimeType,
                previewUrl: signedPreviewUrl,
              };
            }
            const safeRel = rawStoragePath.replace(/^\/+/, '');
            const diskPath = path.resolve(__dirname, safeRel);
            if (!diskPath.startsWith(UPLOADS_ROOT + path.sep) || !fs.existsSync(diskPath)) {
              throw new Error(`Stored file for ${item.filename} is no longer available.`);
            }
            const buffer = await fs.promises.readFile(diskPath);
            return {
              buffer,
              filename: item.filename,
              mimeType: item.mimeType,
              previewUrl: rawStoragePath,
            };
          }

          throw new Error(`Please provide both a Real Reference photo and a Suspicious photo.`);
        };

        const [realSource, suspSource] = await Promise.all([
          resolveImageSource(realUpload, realEvidenceId, 'Real Reference photo'),
          resolveImageSource(suspiciousUpload, suspiciousEvidenceId, 'Suspicious photo'),
        ]);

        const { diffHeatmapBuffer, ...comparison } = await compareRealVsSuspiciousImages({
          realBuffer: realSource.buffer,
          realFilename: realSource.filename,
          realMimeType: realSource.mimeType,
          realPreviewUrl: realSource.previewUrl,
          suspiciousBuffer: suspSource.buffer,
          suspiciousFilename: suspSource.filename,
          suspiciousMimeType: suspSource.mimeType,
          suspiciousPreviewUrl: suspSource.previewUrl,
          comparisonId,
          notes: notes || undefined,
        });

        if (diffHeatmapBuffer) {
          const diffKey = buildUserStoragePath({
            userId: dbUser.uid,
            featureName: 'comparisons',
            itemId: comparisonId,
            extension: 'png',
            suffix: 'diff',
          });
          const savedDiffPath = await uploadToAppFiles(sb, diffKey, diffHeatmapBuffer, 'image/png');
          comparison.diffHeatmapUrl = await createSignedFileUrl(sb, savedDiffPath);
        }

        void logUserActivity(sb, {
          userId: dbUser.uid,
          actionType: 'image_comparison_completed',
          description: `Compared "${realSource.filename}" (Real) vs. "${suspSource.filename}" (Suspicious) — Verdict: ${comparison.verdict}.`,
        });

        res.json({ comparison });
      } catch (error: any) {
        console.error('Error in /api/images/compare:', error);
        res.status(400).json({ error: error?.message || 'Failed to compare images.' });
      }
    }
  );

  // Create & run full multimodal investigation
  app.post(
    '/api/investigations/analyze',
    requireAuth,
    (req: AuthRequest, res, next) => {
      upload.array('files', 12)(req, res, (err: any) => {
        if (err) {
          return res.status(400).json({ error: err.message || 'Invalid file upload.' });
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      try {
        const dbUser = req.dbUser!;
        const title = String(req.body?.title || '').trim() || `Investigation ${new Date().toISOString().slice(0, 10)}`;
        const description = String(req.body?.description || '').trim();
        const pastedText = String(req.body?.pastedText || '').trim();
        const pastedTextTitle = String(req.body?.pastedTextTitle || '').trim() || 'accompanying-statement.txt';

        let clientMetadataList: Array<{
          filename?: string;
          durationSec?: number;
          width?: number;
          height?: number;
          keyframes?: VideoKeyframeInput[];
          acousticFeatures?: AudioAcousticFeatures | null;
        }> = [];

        if (req.body?.clientMetadata) {
          try {
            const parsed = JSON.parse(String(req.body.clientMetadata));
            if (Array.isArray(parsed)) clientMetadataList = parsed;
          } catch {
            // ignore malformed clientMetadata
          }
        }

        const uploadedFiles = (req.files as Express.Multer.File[]) ?? [];
        if (uploadedFiles.length === 0 && !pastedText) {
          return res.status(400).json({
            error: 'Upload at least one image, video, audio, or text evidence file (or supply text/caption evidence).',
          });
        }

        // Create initial investigation shell
        const sb = req.supabaseClient!;
        const investigation = await createInvestigationRecord(sb, {
          userId: dbUser.uid,
          title,
          description,
          overallAssessment: 'Inconclusive',
          overallConfidence: 0,
          summary: 'Analysis in progress...',
          limitations: 'Pending completion of modality analyzers.',
          recommendations: [],
        });

        // Record created ID and uploaded Storage keys so failures clean up cleanly
        res.locals.createdInvestigationId = investigation.id;
        const uploadedStoragePaths: string[] = [];
        res.locals.uploadedStoragePaths = uploadedStoragePaths;

        void logUserActivity(sb, {
          userId: dbUser.uid,
          investigationId: investigation.id,
          actionType: 'investigation_created',
          description: `Opened investigation ${investigation.caseCode}: "${title}" with ${uploadedFiles.length + (pastedText ? 1 : 0)} evidence item(s).`,
        });

        const storedEvidenceInputs: Array<{
          id: number;
          modality: EvidenceModality;
          filename: string;
          classification: any;
          confidence: number;
          technicalSummary: string;
          extractedText?: string | null;
          metadataJson: Record<string, unknown>;
        }> = [];

        // Process uploaded files (and optional pasted text) concurrently while storing in Supabase Storage
        const filePromises = uploadedFiles.map(async (file, idx) => {
          const ext = path.extname(file.originalname).toLowerCase();
          const modality = ALLOWED_EXTENSIONS[ext];
          const sha256Hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
          const storageKey = buildUserStoragePath({
            userId: dbUser.uid,
            featureName: 'investigations',
            itemId: investigation.id,
            extension: ext,
          });
          const storagePath = await uploadToAppFiles(sb, storageKey, file.buffer, file.mimetype);
          uploadedStoragePaths.push(storagePath);

          const clientMeta =
            clientMetadataList.find((m) => m.filename === file.originalname) ??
            clientMetadataList[idx] ??
            {};

          if (modality === 'image') {
            const imgRes = await analyzeImageEvidence({
              buffer: file.buffer,
              filename: file.originalname,
              mimeType: file.mimetype,
              sha256Hash,
              caseDescription: description,
            });
            let elaPath: string | null = null;
            if (imgRes.elaBuffer) {
              const elaKey = buildUserStoragePath({
                userId: dbUser.uid,
                featureName: 'investigations',
                itemId: investigation.id,
                extension: 'png',
                suffix: 'ela',
              });
              elaPath = await uploadToAppFiles(sb, elaKey, imgRes.elaBuffer, 'image/png');
              uploadedStoragePaths.push(elaPath);
            }
            return insertEvidenceItemWithFindings(sb, {
              userId: dbUser.uid,
              investigationId: investigation.id,
              modality: 'image',
              filename: file.originalname,
              mimeType: file.mimetype,
              fileSize: file.size,
              sha256Hash,
              storagePath,
              elaPath,
              metadataJson: imgRes.metadata,
              extractedText: null,
              classification: imgRes.classification,
              confidence: imgRes.confidence,
              technicalSummary: imgRes.technicalSummary,
              findings: imgRes.findings,
            });
          }
          if (modality === 'video') {
            const vidRes = await analyzeVideoEvidence({
              buffer: file.buffer,
              filename: file.originalname,
              mimeType: file.mimetype,
              durationSec: clientMeta.durationSec,
              width: clientMeta.width,
              height: clientMeta.height,
              keyframes: clientMeta.keyframes,
              caseDescription: description,
            });
            return insertEvidenceItemWithFindings(sb, {
              userId: dbUser.uid,
              investigationId: investigation.id,
              modality: 'video',
              filename: file.originalname,
              mimeType: file.mimetype,
              fileSize: file.size,
              sha256Hash,
              storagePath,
              elaPath: null,
              metadataJson: vidRes.metadata,
              extractedText: null,
              classification: vidRes.classification,
              confidence: vidRes.confidence,
              technicalSummary: vidRes.technicalSummary,
              findings: vidRes.findings,
            });
          }
          if (modality === 'audio') {
            const audRes = await analyzeAudioEvidence({
              buffer: file.buffer,
              filename: file.originalname,
              mimeType: file.mimetype,
              acousticFeatures: clientMeta.acousticFeatures,
              caseDescription: description,
            });
            return insertEvidenceItemWithFindings(sb, {
              userId: dbUser.uid,
              investigationId: investigation.id,
              modality: 'audio',
              filename: file.originalname,
              mimeType: file.mimetype,
              fileSize: file.size,
              sha256Hash,
              storagePath,
              elaPath: null,
              metadataJson: audRes.metadata,
              extractedText: audRes.transcript || null,
              classification: audRes.classification,
              confidence: audRes.confidence,
              technicalSummary: audRes.technicalSummary,
              findings: audRes.findings,
            });
          }
          const txtRes = await analyzeTextEvidence({
            buffer: file.buffer,
            filename: file.originalname,
            mimeType: file.mimetype,
            caseDescription: description,
          });
          return insertEvidenceItemWithFindings(sb, {
            userId: dbUser.uid,
            investigationId: investigation.id,
            modality: 'text',
            filename: file.originalname,
            mimeType: file.mimetype,
            fileSize: file.size,
            sha256Hash,
            storagePath,
            elaPath: null,
            metadataJson: txtRes.metadata,
            extractedText: txtRes.extractedText,
            classification: txtRes.classification,
            confidence: txtRes.confidence,
            technicalSummary: txtRes.technicalSummary,
            findings: txtRes.findings,
          });
        });

        const pastedTextPromise = pastedText
          ? (async () => {
              const textBuffer = Buffer.from(pastedText, 'utf8');
              const sha256Hash = crypto.createHash('sha256').update(textBuffer).digest('hex');
              const textKey = buildUserStoragePath({
                userId: dbUser.uid,
                featureName: 'investigations',
                itemId: investigation.id,
                extension: 'txt',
              });
              const storagePath = await uploadToAppFiles(sb, textKey, textBuffer, 'text/plain');
              uploadedStoragePaths.push(storagePath);
              const txtRes = await analyzeTextEvidence({
                buffer: textBuffer,
                filename: pastedTextTitle,
                mimeType: 'text/plain',
                caseDescription: description,
              });
              return insertEvidenceItemWithFindings(sb, {
                userId: dbUser.uid,
                investigationId: investigation.id,
                modality: 'text',
                filename: pastedTextTitle,
                mimeType: 'text/plain',
                fileSize: textBuffer.length,
                sha256Hash,
                storagePath,
                elaPath: null,
                metadataJson: { ...txtRes.metadata, source: 'direct_text_input' },
                extractedText: txtRes.extractedText,
                classification: txtRes.classification,
                confidence: txtRes.confidence,
                technicalSummary: txtRes.technicalSummary,
                findings: txtRes.findings,
              });
            })()
          : null;

        const [fileResults, pastedResult] = await Promise.all([
          Promise.all(filePromises),
          pastedTextPromise,
        ]);

        storedEvidenceInputs.push(...fileResults);
        if (pastedResult) {
          storedEvidenceInputs.push(pastedResult);
        }

        // Run Cross-Modal Correlation across all processed evidence items
        const synthesis = await correlateInvestigationEvidence({
          title,
          description,
          items: storedEvidenceInputs,
        });

        await replaceCrossModalCorrelations(sb, dbUser.uid, investigation.id, synthesis.correlations);
        await updateInvestigationSynthesis(sb, dbUser.uid, investigation.id, {
          overallAssessment: synthesis.overallAssessment,
          overallConfidence: synthesis.overallConfidence,
          summary: synthesis.summary,
          limitations: synthesis.limitations,
          recommendations: synthesis.recommendations,
        });

        void logUserActivity(sb, {
          userId: dbUser.uid,
          investigationId: investigation.id,
          actionType: 'analysis_completed',
          description: `Completed forensic pipeline for ${investigation.caseCode} — Assessment: ${synthesis.overallAssessment}.`,
        });

        const fullInvestigation = await getInvestigationDetail(sb, dbUser.uid, investigation.id);
        res.status(201).json({ investigation: fullInvestigation });
      } catch (error: any) {
        console.error('Error in /api/investigations/analyze:', error);
        const failedId = res.locals.createdInvestigationId as number | undefined;
        const partialPaths = (res.locals.uploadedStoragePaths as string[] | undefined) ?? [];
        if (partialPaths.length > 0 && req.supabaseClient && req.dbUser) {
          await removeFromAppFiles(req.supabaseClient, req.dbUser.uid, partialPaths).catch(() => {});
        }
        if (failedId && req.supabaseClient && req.dbUser) {
          await updateInvestigationSynthesis(req.supabaseClient, req.dbUser.uid, failedId, {
            overallAssessment: 'Analysis Unavailable',
            overallConfidence: 0,
            summary: `Analysis stopped before completion: ${error?.message || 'Unexpected server error.'}`,
            limitations: 'Check could not complete; retry with the original file.',
            recommendations: ['Re-upload the file or retry the check.'],
          }).catch(() => {});
        }
        res.status(500).json({ error: error.message || 'Forensic analysis pipeline failed.' });
      }
    }
  );

  // Ensure API errors always return JSON rather than HTML or dropped sockets
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled /api route error:', err);
    if (!res.headersSent) {
      res.status(err?.status || 500).json({ error: err?.message || 'Unexpected API error.' });
    }
  });

  // Synchronous popup bootstrapper: preserves user-click activation and binds a top-level relay cookie
  app.get(['/auth/oauth-popup', '/auth/oauth-popup/'], (req, res) => {
    const relayParam = typeof req.query.relay === 'string' ? req.query.relay : '';
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (isValidRelayId(relayParam)) {
      res.setHeader(
        'Set-Cookie',
        `tl_oauth_relay=${encodeURIComponent(relayParam)}; Path=/; Max-Age=300; HttpOnly; SameSite=Lax${
          isHttps ? '; Secure' : ''
        }`
      );
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Connecting to Google…</title>
  </head>
  <body style="font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 100vh; margin: 0; background: #0B1120; color: #F8FAFC;">
    <p style="font-size: 14px; font-weight: 500; margin: 0;">Connecting to Google…</p>
    <p style="font-size: 12px; color: #94A3B8; margin: 0;">You will be redirected automatically.</p>
  </body>
</html>`);
  });

  // Lightweight OAuth callback relay for Supabase Google OAuth (both popup and full-page redirect)
  app.get(['/auth/callback', '/auth/callback/'], (req, res) => {
    const rawRelayCookie = readCookie(req.headers.cookie, 'tl_oauth_relay');
    const relayId = isValidRelayId(rawRelayCookie) ? rawRelayCookie : '';
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

    if (rawRelayCookie !== null) {
      res.setHeader(
        'Set-Cookie',
        `tl_oauth_relay=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${isHttps ? '; Secure' : ''}`
      );
    }

    // If the relay cookie was present and query params already arrived on the server, store immediately
    const serverQueryIdx = req.originalUrl.indexOf('?');
    const serverSearch = serverQueryIdx >= 0 ? req.originalUrl.slice(serverQueryIdx) : '';
    if (relayId && (serverSearch.includes('code=') || serverSearch.includes('error='))) {
      sweepOAuthRelayStore();
      oauthRelayStore.set(relayId, {
        search: serverSearch,
        hash: '',
        createdAt: Date.now(),
      });
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Completing Sign In</title>
  </head>
  <body style="font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0B1120; color: #F8FAFC;">
    <p style="font-size: 14px;">Completing Google sign-in…</p>
    <script>
      (function () {
        var relayId = ${JSON.stringify(relayId)};
        var payload = {
          type: 'SUPABASE_OAUTH_CALLBACK',
          search: window.location.search || '',
          hash: window.location.hash || ''
        };
        try {
          window.localStorage.setItem('truthlens_supabase_oauth_result', JSON.stringify(payload));
        } catch (e) {}
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('truthlens_supabase_oauth');
            ch.postMessage(payload);
            ch.close();
          }
        } catch (e) {}
        var hasOpener = Boolean(window.opener && !window.opener.closed);
        if (hasOpener) {
          try {
            window.opener.postMessage(payload, window.location.origin);
          } catch (e) {
            try {
              window.opener.postMessage(payload, '*');
            } catch (e2) {}
          }
        }
        var isPopup = hasOpener || window.name === 'truthlens_google_oauth' || Boolean(relayId);
        if (isPopup) {
          var closePopup = function () {
            setTimeout(function () {
              window.close();
            }, 120);
          };
          if (relayId && typeof fetch === 'function') {
            Promise.race([
              fetch('/api/auth/oauth-relay', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  relayId: relayId,
                  search: payload.search,
                  hash: payload.hash
                }),
                keepalive: true
              }).catch(function () {}),
              new Promise(function (resolve) { setTimeout(resolve, 600); })
            ]).then(closePopup);
          } else {
            closePopup();
          }
        } else {
          window.location.replace('/' + (window.location.search || '') + (window.location.hash || ''));
        }
      })();
    </script>
  </body>
</html>`);
  });

  // Vite middleware in dev / static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`TruthLens Forensics server listening on http://0.0.0.0:${PORT}`);
  });
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 290_000;
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection in TruthLens server:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception in TruthLens server:', err);
});

startServer().catch((err) => {
  console.error('Failed to start TruthLens server:', err);
  process.exit(1);
});
