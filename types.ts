
export enum TutorMode {
  CONVERSATION = 'CONVERSATION',
  IELTS = 'IELTS',
  TUTOR_30_DAYS = 'TUTOR_30_DAYS'
}

export interface Message {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
}

export interface AppState {
  messages: Message[];
  mode: TutorMode;
  isLoading: boolean;
  isVoiceActive: boolean;
}

export interface Transcription {
  text: string;
  role: 'user' | 'model';
}
