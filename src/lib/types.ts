export type Skill = "grammaire" | "vocabulaire" | "CO" | "CE" | "EE" | "EO";
export type CefrLevel = "A1" | "A2" | "B1" | "B2";
export type MaterialType = "gramatica" | "exercicios" | "metodo" | "audio" | "simulado";
export type ChapterStatus = "nao_iniciado" | "em_andamento" | "concluido";
export type CheckpointType = "fim_de_fase" | "inscricao" | "simulado";
export type ErrorCategory =
  | "gramatica"
  | "conjugacao"
  | "vocabulario"
  | "ortografia"
  | "preposicao"
  | "pronuncia"
  | "compreensao"
  | "outro";
export type WordGender = "m" | "f" | "m_f" | "nenhum";

export type Phase = {
  id: string;
  name: string;
  level: CefrLevel;
  week_start: number;
  week_end: number;
  start_date: string;
  end_date: string;
  goals: string[];
};
export type Material = { id: string; title: string; type: MaterialType; level: CefrLevel | null; source_id?: string | null };
export type Chapter = {
  id: string;
  material_id: string;
  number: number;
  title: string;
  page_start: number | null;
  page_end: number | null;
  status: ChapterStatus;
  completed_at: string | null;
};
export type StudySession = {
  id: string;
  date: string;
  duration_min: number;
  skill: Skill;
  material_id: string | null;
  chapter_id: string | null;
  pages: string | null;
  notes: string | null;
};
export type WeeklyBlock = {
  id: string;
  weekday: number;
  position: number;
  skill: Skill;
  duration_min: number;
  description: string;
};
export type BlockCompletion = { id: string; block_id: string; week_start_date: string; done: boolean };
export type Checkpoint = {
  id: string;
  week: number;
  date: string;
  type: CheckpointType;
  title: string;
  done: boolean;
  done_at: string | null;
};
export type MockExam = {
  id: string;
  checkpoint_id: string | null;
  date: string;
  co: number | null;
  ce: number | null;
  ee: number | null;
  eo: number | null;
  notes: string | null;
};
export type ErrorEntry = {
  id: string;
  category: ErrorCategory;
  wrong: string;
  correct: string;
  explanation: string | null;
  reviewed: boolean;
  created_at: string;
};
export type VocabWord = {
  id: string;
  word: string;
  gender: WordGender;
  translation: string;
  example: string | null;
  ease: number;
  repetitions: number;
  interval_days: number;
  next_review_at: string;
};

export type Profile = {
  user_id: string;
  plan_start: string;
  exam_date: string | null;
  weekly_goal_min: number;
};

export type StudySource = {
  id: string;
  title: string;
  file_name: string;
  file_size: number;
  page_count: number;
  extracted_text: string;
  pages_json?: string[] | null;
  selected: boolean;
  created_at: string;
};

export type StudyAiPlanStep = {
  week_label: string;
  topic: string;
  skill: Skill;
  duration_min: number;
  activity: string;
  source_ref: string;
};

export type StudyAiPlanData = {
  summary: string;
  key_topics: string[];
  steps: StudyAiPlanStep[];
  tcf_tips: string[];
};

export type StudyAiPlan = {
  id: string;
  title: string;
  goal: string;
  source_ids: string[];
  plan_json: StudyAiPlanData;
  created_at: string;
};

export type StudyAiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  source_titles: string[];
  created_at: string;
};

export type AiProvider = "gemini" | "openai" | "anthropic" | "openai_compatible";

export type AiSettingPublic = {
  id: string;
  provider: AiProvider;
  label: string;
  model: string;
  has_key: boolean;
  key_hint: string | null;
  base_url: string | null;
  is_active: boolean;
  created_at: string;
};

export type ExerciseMode = "qcm" | "co" | "ee" | "eo";

export type QcmQuestion = {
  id: string;
  passage?: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  source_ref?: string;
};

export type QcmContent = {
  instructions: string;
  questions: QcmQuestion[];
  vocabulary?: { word: string; gender: WordGender; translation: string; example?: string }[];
};

export type CoContent = {
  instructions: string;
  audio_title: string;
  audio_script: string;
  questions: QcmQuestion[];
  vocabulary?: { word: string; gender: WordGender; translation: string; example?: string }[];
};

export type EeContent = {
  tache: 1 | 2 | 3;
  prompt_fr: string;
  instructions_pt: string;
  min_words: number;
  max_words: number;
  criteria: string[];
  useful_expressions: string[];
};

export type EoContent = {
  tache: 1 | 2 | 3;
  prep_seconds: number;
  speak_seconds: number;
  prompt_fr: string;
  instructions_pt: string;
  idea_outline: string[];
  b2_connectors: string[];
};

export type TcfEvalCriterion = {
  name: string;
  score: number;
  comment: string;
};

export type EeEvaluation = {
  text: string;
  word_count: number;
  score: number;
  nclc_label: string;
  feedback_pt: string;
  corrected_text: string;
  criteria_breakdown?: TcfEvalCriterion[];
  errors: { category: ErrorCategory; wrong: string; correct: string; explanation: string }[];
};

export type QcmSubmission = {
  answers: number[];
  correct_count: number;
  total: number;
};

export type StudyExercise = {
  id: string;
  title: string;
  mode: ExerciseMode;
  level: CefrLevel;
  skill: Skill;
  source_ids: string[];
  page_range: string | null;
  content_json: QcmContent | CoContent | EeContent | EoContent;
  submission_json: QcmSubmission | EeEvaluation | { notes: string } | null;
  score: number | null;
  completed_at: string | null;
  created_at: string;
};

export type TcfSimAudioItem = {
  id: string;
  level: CefrLevel;
  audio_title: string;
  audio_script: string;
  transcript_translation?: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  option_explanations_pt?: string[];
};

export type TcfSimReadItem = {
  id: string;
  level: CefrLevel;
  title: string;
  passage: string;
  passage_translation?: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  option_explanations_pt?: string[];
};

export type TcfSimInterviewTurn = {
  role: "examiner" | "candidate";
  text: string;
};

export type ErrorDrillItem = {
  id: string;
  category: ErrorCategory;
  prompt_pt: string;
  sentence: string;
  options: string[];
  correct_index: number;
  explanation_pt: string;
};

export type TcfSimSpeakTask = {
  tache: 1 | 2 | 3;
  prep_seconds: number;
  speak_seconds: number;
  prompt_fr: string;
  context_pt: string;
  b2_tips: string[];
};

export type TcfSimWriteTask = {
  tache: 1 | 2 | 3;
  min_words: number;
  max_words: number;
  prompt_fr: string;
  instructions_pt: string;
};

export type TcfSimEvalResult = {
  score: number;
  nclc_label: string;
  feedback_pt: string;
  corrected_text: string;
  criteria_breakdown?: TcfEvalCriterion[];
  errors: { category: ErrorCategory; wrong: string; correct: string; explanation: string }[];
};
