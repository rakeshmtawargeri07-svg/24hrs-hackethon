import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSupabaseDbError } from '../lib/supabaseServer.ts';
import {
  createSignedFileUrlMap,
  removeFromAppFiles,
} from '../lib/supabaseStorage.ts';
import type {
  ActivityLog,
  CrossModalCorrelation,
  DashboardData,
  EvidenceItem,
  EvidenceModality,
  FindingRegion,
  ForensicClassification,
  ForensicFinding,
  InvestigationDetail,
  InvestigationSummary,
} from '../types/forensics.ts';

interface InvestigationDbRow {
  id: number;
  user_id: string;
  case_code: string;
  title: string;
  description: string;
  overall_assessment: ForensicClassification;
  overall_confidence: number;
  summary: string;
  limitations: string;
  recommendations: string[] | null;
  created_at: string;
  updated_at: string;
}

interface EvidenceDbRow {
  id: number;
  user_id: string;
  investigation_id: number;
  modality: EvidenceModality;
  filename: string;
  mime_type: string;
  file_size: number;
  sha256_hash: string;
  storage_path: string;
  ela_path: string | null;
  metadata_json: Record<string, unknown> | null;
  extracted_text: string | null;
  classification: ForensicClassification;
  confidence: number;
  technical_summary: string;
  created_at: string;
}

interface FindingDbRow {
  id: number;
  user_id: string;
  evidence_item_id: number;
  what_detected: string;
  where_detected: string;
  why_flagged: string;
  analysis_method: string;
  confidence: number;
  limitations: string;
  classification: ForensicClassification;
  region_json: FindingRegion | null;
  created_at: string;
}

interface CorrelationDbRow {
  id: number;
  user_id: string;
  investigation_id: number;
  pair_type: string;
  title: string;
  source_evidence_ids: number[] | null;
  finding_summary: string;
  consistency_status: ForensicClassification;
  confidence: number;
  limitations: string;
  created_at: string;
}

interface ActivityDbRow {
  id: number;
  user_id: string;
  investigation_id: number | null;
  action_type: string;
  description: string;
  created_at: string;
}

function mapInvestigationRow(row: InvestigationDbRow) {
  return {
    id: row.id,
    caseCode: row.case_code,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    overallAssessment: row.overall_assessment,
    overallConfidence: row.overall_confidence,
    summary: row.summary,
    limitations: row.limitations,
    recommendations: Array.isArray(row.recommendations) ? row.recommendations : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEvidenceRow(row: EvidenceDbRow): EvidenceItem {
  return {
    id: row.id,
    investigationId: row.investigation_id,
    modality: row.modality,
    filename: row.filename,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    sha256Hash: row.sha256_hash,
    storagePath: row.storage_path,
    elaPath: row.ela_path,
    metadataJson: row.metadata_json ?? {},
    extractedText: row.extracted_text,
    classification: row.classification,
    confidence: row.confidence,
    technicalSummary: row.technical_summary,
    createdAt: row.created_at,
  };
}

async function hydrateEvidenceSignedUrls<T extends EvidenceItem>(
  supabase: SupabaseClient,
  items: T[]
): Promise<T[]> {
  if (items.length === 0) return items;
  const signedMap = await createSignedFileUrlMap(
    supabase,
    items.flatMap((item) => [item.storagePath, item.elaPath])
  );
  return items.map((item) => ({
    ...item,
    storagePath: signedMap.get(item.storagePath) ?? item.storagePath,
    elaPath: item.elaPath ? signedMap.get(item.elaPath) ?? item.elaPath : null,
  }));
}

function mapFindingRow(row: FindingDbRow): ForensicFinding {
  return {
    id: row.id,
    evidenceItemId: row.evidence_item_id,
    whatDetected: row.what_detected,
    whereDetected: row.where_detected,
    whyFlagged: row.why_flagged,
    analysisMethod: row.analysis_method,
    confidence: row.confidence,
    limitations: row.limitations,
    classification: row.classification,
    regionJson: row.region_json ?? null,
    createdAt: row.created_at,
  };
}

function mapCorrelationRow(row: CorrelationDbRow): CrossModalCorrelation {
  return {
    id: row.id,
    investigationId: row.investigation_id,
    pairType: row.pair_type,
    title: row.title,
    sourceEvidenceIds: Array.isArray(row.source_evidence_ids) ? row.source_evidence_ids : [],
    findingSummary: row.finding_summary,
    consistencyStatus: row.consistency_status,
    confidence: row.confidence,
    limitations: row.limitations,
    createdAt: row.created_at,
  };
}

function mapActivityRow(row: ActivityDbRow): ActivityLog {
  return {
    id: row.id,
    userId: row.user_id,
    investigationId: row.investigation_id ?? null,
    actionType: row.action_type,
    description: row.description,
    createdAt: row.created_at,
  };
}

export interface CreateInvestigationInput {
  userId: string;
  title: string;
  description: string;
  overallAssessment: ForensicClassification;
  overallConfidence: number;
  summary: string;
  limitations: string;
  recommendations: string[];
}

export async function generateCaseCode(): Promise<string> {
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  const year = new Date().getFullYear();
  return `TL-${year}-${randomDigits}`;
}

export async function createInvestigationRecord(
  supabase: SupabaseClient,
  input: CreateInvestigationInput
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const caseCode = await generateCaseCode();
    const { data, error } = await supabase
      .from('investigations')
      .insert({
        user_id: input.userId,
        case_code: caseCode,
        title: input.title,
        description: input.description,
        overall_assessment: input.overallAssessment,
        overall_confidence: input.overallConfidence,
        summary: input.summary,
        limitations: input.limitations,
        recommendations: input.recommendations,
      })
      .select('*')
      .single();

    if (!error && data) {
      return mapInvestigationRow(data as InvestigationDbRow);
    }

    if (error?.code === '23505' && attempt < 2) {
      continue;
    }

    console.error('Supabase error in createInvestigationRecord:', error);
    throw formatSupabaseDbError(error, 'Failed to create investigation record.');
  }

  throw new Error('Failed to create investigation record.');
}

export async function updateInvestigationSynthesis(
  supabase: SupabaseClient,
  userId: string,
  investigationId: number,
  updates: {
    title?: string;
    description?: string;
    overallAssessment?: ForensicClassification;
    overallConfidence?: number;
    summary?: string;
    limitations?: string;
    recommendations?: string[];
  }
) {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (updates.title !== undefined) payload.title = updates.title;
  if (updates.description !== undefined) payload.description = updates.description;
  if (updates.overallAssessment !== undefined) payload.overall_assessment = updates.overallAssessment;
  if (updates.overallConfidence !== undefined) payload.overall_confidence = updates.overallConfidence;
  if (updates.summary !== undefined) payload.summary = updates.summary;
  if (updates.limitations !== undefined) payload.limitations = updates.limitations;
  if (updates.recommendations !== undefined) payload.recommendations = updates.recommendations;

  const { data, error } = await supabase
    .from('investigations')
    .update(payload)
    .eq('id', investigationId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('Supabase error in updateInvestigationSynthesis:', error);
    throw formatSupabaseDbError(error, 'Failed to update investigation.');
  }

  return data ? mapInvestigationRow(data as InvestigationDbRow) : undefined;
}

export async function insertEvidenceItemWithFindings(
  supabase: SupabaseClient,
  params: {
    userId: string;
    investigationId: number;
    modality: EvidenceModality;
    filename: string;
    mimeType: string;
    fileSize: number;
    sha256Hash: string;
    storagePath: string;
    elaPath: string | null;
    metadataJson: Record<string, unknown>;
    extractedText: string | null;
    classification: ForensicClassification;
    confidence: number;
    technicalSummary: string;
    findings: Array<{
      whatDetected: string;
      whereDetected: string;
      whyFlagged: string;
      analysisMethod: string;
      confidence: number;
      limitations: string;
      classification: ForensicClassification;
      regionJson: FindingRegion | null;
    }>;
  }
) {
  const { data: itemData, error: itemError } = await supabase
    .from('evidence_items')
    .insert({
      user_id: params.userId,
      investigation_id: params.investigationId,
      modality: params.modality,
      filename: params.filename,
      mime_type: params.mimeType,
      file_size: params.fileSize,
      sha256_hash: params.sha256Hash,
      storage_path: params.storagePath,
      ela_path: params.elaPath,
      metadata_json: params.metadataJson,
      extracted_text: params.extractedText,
      classification: params.classification,
      confidence: params.confidence,
      technical_summary: params.technicalSummary,
    })
    .select('*')
    .single();

  if (itemError || !itemData) {
    console.error('Supabase error in insertEvidenceItemWithFindings (item):', itemError);
    throw formatSupabaseDbError(itemError, 'Failed to store evidence item.');
  }

  const mappedItem = mapEvidenceRow(itemData as EvidenceDbRow);

  if (params.findings.length > 0) {
    const { error: findingsError } = await supabase.from('forensic_findings').insert(
      params.findings.map((f) => ({
        user_id: params.userId,
        evidence_item_id: mappedItem.id,
        what_detected: f.whatDetected,
        where_detected: f.whereDetected,
        why_flagged: f.whyFlagged,
        analysis_method: f.analysisMethod,
        confidence: f.confidence,
        limitations: f.limitations,
        classification: f.classification,
        region_json: f.regionJson,
      }))
    );

    if (findingsError) {
      console.error('Supabase error in insertEvidenceItemWithFindings (findings):', findingsError);
      throw formatSupabaseDbError(findingsError, 'Failed to store forensic findings.');
    }
  }

  return mappedItem;
}

export async function replaceCrossModalCorrelations(
  supabase: SupabaseClient,
  userId: string,
  investigationId: number,
  correlations: Array<{
    pairType: string;
    title: string;
    sourceEvidenceIds: number[];
    findingSummary: string;
    consistencyStatus: ForensicClassification;
    confidence: number;
    limitations: string;
  }>
) {
  const { error: deleteError } = await supabase
    .from('cross_modal_correlations')
    .delete()
    .eq('investigation_id', investigationId)
    .eq('user_id', userId);

  if (deleteError) {
    console.error('Supabase error in replaceCrossModalCorrelations (delete):', deleteError);
    throw formatSupabaseDbError(deleteError, 'Failed to update cross-modal correlations.');
  }

  if (correlations.length === 0) return [];

  const { data, error: insertError } = await supabase
    .from('cross_modal_correlations')
    .insert(
      correlations.map((c) => ({
        user_id: userId,
        investigation_id: investigationId,
        pair_type: c.pairType,
        title: c.title,
        source_evidence_ids: c.sourceEvidenceIds,
        finding_summary: c.findingSummary,
        consistency_status: c.consistencyStatus,
        confidence: c.confidence,
        limitations: c.limitations,
      }))
    )
    .select('*');

  if (insertError) {
    console.error('Supabase error in replaceCrossModalCorrelations (insert):', insertError);
    throw formatSupabaseDbError(insertError, 'Failed to store cross-modal correlations.');
  }

  return ((data ?? []) as CorrelationDbRow[]).map(mapCorrelationRow);
}

export async function logUserActivity(
  supabase: SupabaseClient,
  params: {
    userId: string;
    investigationId?: number | null;
    actionType: string;
    description: string;
  }
) {
  const { error } = await supabase.from('activity_logs').insert({
    user_id: params.userId,
    investigation_id: params.investigationId ?? null,
    action_type: params.actionType,
    description: params.description,
  });

  if (error) {
    console.error('Supabase error in logUserActivity:', error);
  }
}

export async function getUserDashboardData(
  supabase: SupabaseClient,
  userId: string
): Promise<DashboardData> {
  const { data: invRows, error: invError } = await supabase
    .from('investigations')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (invError) {
    console.error('Supabase error in getUserDashboardData (investigations):', invError);
    throw formatSupabaseDbError(invError, 'Failed to load forensic dashboard data.');
  }

  const userInvestigations = ((invRows ?? []) as InvestigationDbRow[]).map(mapInvestigationRow);
  const investigationIds = userInvestigations.map((i) => i.id);

  let items: EvidenceItem[] = [];
  if (investigationIds.length > 0) {
    const { data: itemRows, error: itemError } = await supabase
      .from('evidence_items')
      .select('*')
      .in('investigation_id', investigationIds)
      .order('created_at', { ascending: false });

    if (itemError) {
      console.error('Supabase error in getUserDashboardData (evidence):', itemError);
      throw formatSupabaseDbError(itemError, 'Failed to load evidence items.');
    }

    items = await hydrateEvidenceSignedUrls(
      supabase,
      ((itemRows ?? []) as EvidenceDbRow[]).map(mapEvidenceRow)
    );
  }

  const { data: logRows, error: logError } = await supabase
    .from('activity_logs')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(12);

  if (logError) {
    console.error('Supabase error in getUserDashboardData (activity_logs):', logError);
    throw formatSupabaseDbError(logError, 'Failed to load activity logs.');
  }

  const logs = ((logRows ?? []) as ActivityDbRow[]).map(mapActivityRow);

  const totalFiles = items.length;
  const suspiciousFiles = items.filter((i) => i.classification === 'Suspicious').length;
  const verifiedLowRiskFiles = items.filter(
    (i) => i.classification === 'No Significant Indicators Detected'
  ).length;

  const modalityCounts = {
    image: items.filter((i) => i.modality === 'image').length,
    video: items.filter((i) => i.modality === 'video').length,
    audio: items.filter((i) => i.modality === 'audio').length,
    text: items.filter((i) => i.modality === 'text').length,
  };

  const classificationCounts = {
    Suspicious: suspiciousFiles,
    'No Significant Indicators Detected': verifiedLowRiskFiles,
    Inconclusive: items.filter((i) => i.classification === 'Inconclusive').length,
    'Analysis Unavailable': items.filter((i) => i.classification === 'Analysis Unavailable').length,
  };

  const evidenceByInv = new Map<number, EvidenceItem[]>();
  for (const item of items) {
    const arr = evidenceByInv.get(item.investigationId) ?? [];
    arr.push(item);
    evidenceByInv.set(item.investigationId, arr);
  }

  const enrichedInvestigations: InvestigationSummary[] = userInvestigations.map((inv) => ({
    ...inv,
    evidenceCount: (evidenceByInv.get(inv.id) ?? []).length,
    modalities: Array.from(new Set((evidenceByInv.get(inv.id) ?? []).map((e) => e.modality))),
  }));

  return {
    stats: {
      totalFiles,
      suspiciousFiles,
      verifiedLowRiskFiles,
      totalInvestigations: userInvestigations.length,
      modalityCounts,
      classificationCounts,
    },
    investigations: enrichedInvestigations,
    recentActivity: logs,
    evidenceItems: items,
  };
}

export async function getInvestigationDetail(
  supabase: SupabaseClient,
  userId: string,
  investigationId: number
): Promise<InvestigationDetail | null> {
  const { data: invData, error: invError } = await supabase
    .from('investigations')
    .select('*')
    .eq('id', investigationId)
    .eq('user_id', userId)
    .maybeSingle();

  if (invError) {
    console.error('Supabase error in getInvestigationDetail (investigation):', invError);
    throw formatSupabaseDbError(invError, 'Failed to load investigation details.');
  }

  if (!invData) return null;

  const inv = mapInvestigationRow(invData as InvestigationDbRow);

  const { data: itemRows, error: itemError } = await supabase
    .from('evidence_items')
    .select('*')
    .eq('investigation_id', inv.id)
    .order('id', { ascending: true });

  if (itemError) {
    console.error('Supabase error in getInvestigationDetail (evidence):', itemError);
    throw formatSupabaseDbError(itemError, 'Failed to load evidence items.');
  }

  const items = await hydrateEvidenceSignedUrls(
    supabase,
    ((itemRows ?? []) as EvidenceDbRow[]).map(mapEvidenceRow)
  );
  const itemIds = items.map((i) => i.id);

  let findings: ForensicFinding[] = [];
  if (itemIds.length > 0) {
    const { data: findingRows, error: findingError } = await supabase
      .from('forensic_findings')
      .select('*')
      .in('evidence_item_id', itemIds)
      .order('id', { ascending: true });

    if (findingError) {
      console.error('Supabase error in getInvestigationDetail (findings):', findingError);
      throw formatSupabaseDbError(findingError, 'Failed to load forensic findings.');
    }

    findings = ((findingRows ?? []) as FindingDbRow[]).map(mapFindingRow);
  }

  const { data: corrRows, error: corrError } = await supabase
    .from('cross_modal_correlations')
    .select('*')
    .eq('investigation_id', inv.id)
    .order('id', { ascending: true });

  if (corrError) {
    console.error('Supabase error in getInvestigationDetail (correlations):', corrError);
    throw formatSupabaseDbError(corrError, 'Failed to load cross-modal correlations.');
  }

  const correlations = ((corrRows ?? []) as CorrelationDbRow[]).map(mapCorrelationRow);

  const findingsByItem = new Map<number, ForensicFinding[]>();
  for (const f of findings) {
    const arr = findingsByItem.get(f.evidenceItemId) ?? [];
    arr.push(f);
    findingsByItem.set(f.evidenceItemId, arr);
  }

  return {
    ...inv,
    evidenceItems: items.map((item) => ({
      ...item,
      findings: findingsByItem.get(item.id) ?? [],
    })),
    correlations,
  };
}

export async function deleteUserInvestigation(
  supabase: SupabaseClient,
  userId: string,
  investigationId: number
) {
  // Fetch associated evidence storage paths before deleting database rows
  const { data: evidenceRows, error: fetchError } = await supabase
    .from('evidence_items')
    .select('storage_path, ela_path')
    .eq('investigation_id', investigationId)
    .eq('user_id', userId);

  if (fetchError) {
    console.error('Supabase error in deleteUserInvestigation (fetch evidence):', fetchError);
    throw formatSupabaseDbError(fetchError, 'Failed to inspect investigation files before deletion.');
  }

  const storagePaths = (evidenceRows ?? []).flatMap((row: { storage_path: string; ela_path: string | null }) => [
    row.storage_path,
    row.ela_path,
  ]);

  if (storagePaths.length > 0) {
    await removeFromAppFiles(supabase, userId, storagePaths);
  }

  const { data, error } = await supabase
    .from('investigations')
    .delete()
    .eq('id', investigationId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('Supabase error in deleteUserInvestigation:', error);
    throw formatSupabaseDbError(error, 'Failed to delete investigation.');
  }

  return data ? mapInvestigationRow(data as InvestigationDbRow) : null;
}

export async function deleteUserEvidenceItem(
  supabase: SupabaseClient,
  userId: string,
  evidenceId: number
): Promise<EvidenceItem | null> {
  const existing = await getUserEvidenceItemById(supabase, userId, evidenceId);
  if (!existing) return null;

  await removeFromAppFiles(supabase, userId, [existing.storagePath, existing.elaPath]);

  const { data, error } = await supabase
    .from('evidence_items')
    .delete()
    .eq('id', evidenceId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('Supabase error in deleteUserEvidenceItem:', error);
    throw formatSupabaseDbError(error, 'Failed to delete evidence item.');
  }

  return data ? mapEvidenceRow(data as EvidenceDbRow) : null;
}

export async function getUserEvidenceItemById(
  supabase: SupabaseClient,
  userId: string,
  evidenceId: number
): Promise<EvidenceItem | null> {
  const { data, error } = await supabase
    .from('evidence_items')
    .select('*')
    .eq('id', evidenceId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('Supabase error in getUserEvidenceItemById:', error);
    return null;
  }

  return data ? mapEvidenceRow(data as EvidenceDbRow) : null;
}
