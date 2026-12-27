export type CheckInStatus = 'ON_TIME' | 'LATE';
export type CheckOutStatus = 'ON_TIME' | 'EARLY_DEPARTURE';
export type AttendanceClassification = 'ON_TIME' | 'LATE' | 'EARLY_DEPARTURE';

export interface ApiErrorBody {
  detail: string;
  code: string;
}

export interface WorkSchedule {
  timezone: string;
  work_start_time: string;
  work_end_time: string;
}

export interface HealthResponse {
  status: string;
  models: {
    yolo: boolean;
    landmarks: boolean;
    facenet: boolean;
  };
  registered_employees: number;
  face_verification_release_approved?: boolean;
  work_schedule?: WorkSchedule;
}

export interface WorkstationStatus {
  kiosk_authorized: boolean;
  session_id: string | null;
  workstation_label: string | null;
  expires_at: string | null;
  face_verification_release_approved: boolean;
  work_schedule: WorkSchedule;
}

export interface WorkstationSession {
  session_id: string;
  workstation_label: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  is_active: boolean;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface AdminUser {
  id: number;
  username: string;
}

export interface Employee {
  id: number;
  employee_code: string;
  full_name: string;
  position: string;
  is_active: boolean;
  face_registered: boolean;
  face_samples: number;
  created_at?: string;
  updated_at?: string;
}

export interface NextEmployeeCodeResponse {
  employee_code: string;
}

export interface FaceInfoResponse {
  count: number;
  updated_at: string;
  poses: string[];
}

export interface FaceResultItem {
  pose: string;
  ok: boolean;
  reason: string | null;
}

export interface RegisterFaceResponse {
  registered: boolean;
  valid_count: number;
  results: FaceResultItem[];
}

export interface ChallengeResponse {
  challenge_id: string;
  kind: 'blink' | 'turn';
  sequence: ['left', 'right'] | ['right', 'left'] | null;
  instruction: string;
  window_seconds: number;
  expires_at: string;
}

export interface VerifyResponse {
  status: 'accepted' | 'rejected';
  reason: string | null;
  message: string;
  employee: {
    id: number;
    full_name: string;
    employee_code: string;
  } | null;
  attendance: {
    type: 'check_in' | 'check_out';
    at: string;
    work_date: string;
    classification?: AttendanceClassification | null;
    check_in_status?: CheckInStatus | null;
    check_out_status?: CheckOutStatus | null;
  } | null;
  debug: Record<string, unknown> | null;
}

export interface TodayAttendanceItem {
  employee_id: number;
  full_name: string;
  employee_code: string;
  work_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_status: CheckInStatus | null;
  check_out_status: CheckOutStatus | null;
}

export interface DailyReportItem {
  work_date: string;
  employee_id: number;
  employee_code: string;
  full_name: string;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_status: CheckInStatus | null;
  check_out_status: CheckOutStatus | null;
  duration_minutes: number | null;
}

export interface MonthlyReportItem {
  employee_id: number;
  employee_code: string;
  full_name: string;
  days_present: number;
  days_with_checkout: number;
  total_work_minutes: number;
  on_time_count: number;
  late_count: number;
  early_departure_count: number;
}

export interface EvaluationTrial {
  id: number;
  scenario: 'REAL' | 'PRINT' | 'SCREEN' | null;
  variant: string | null;
  lighting: 'BRIGHT' | 'DIM' | null;
  distance_cm: number | null;
  subject_employee_id: number | null;
  note: string | null;
  status: 'accepted' | 'rejected';
  reason: string | null;
  created_at: string;
  challenge_kind: string | null;
  match_distance: number | null;
  matched_employee_id: number | null;
  liveness_passed: boolean | null;
  processing_ms: number | null;
  is_valid_trial: boolean;
}

export interface ScenarioSummary {
  total: number;
  accepted: number;
  rejected: number;
  far_percent: number;
  frr_percent: number;
  attack_rejection_rate_percent: number;
  liveness_rejected: number;
  identity_rejected: number;
  misidentified: number;
  other_rejected: number;
  technical_excluded: number;
  accuracy_percent: number;
}

export interface EvaluationSummary {
  target_per_scenario: number;
  scenarios: {
    REAL: ScenarioSummary;
    PRINT: ScenarioSummary;
    SCREEN: ScenarioSummary;
  };
  breakdown: {
    overall?: {
      total_trials_recorded?: number;
      total_valid_trials?: number;
      total_target_trials?: number;
      technical_excluded?: number;
      overall_accuracy_percent?: number;
      accuracy_percent?: number;
      matrix_complete?: boolean;
      incomplete_scenarios?: string[];
    };
    experiment_matrix?: {
      complete?: boolean;
      target_total?: number;
      actual_valid_total?: number;
      incomplete_scenarios?: string[];
    };
    eer?: {
      available?: boolean;
      eer_percent?: number | null;
      threshold?: number | null;
      reason?: string | null;
    };
  };
}
