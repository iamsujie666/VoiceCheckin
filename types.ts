export enum Mood {
  Passionate = 'passionate', // Red
  Calm = 'calm',             // Blue
  Humorous = 'humorous',     // Yellow
  Professional = 'professional', // Gray/Slate
  Energetic = 'energetic',   // Orange
  Urgent = 'urgent'          // Pink
}

export interface VoiceCardData {
  id: string; // The internal logic ID (timestamp string usually)
  firebaseKey?: string; // The specific key in Firebase Database (needed for deletion)
  name: string;
  title: string;
  summary: string;
  mood: Mood;
  keywords: string[];      // New: For Tag Cloud
  audioBase64?: string;    // New: For Playback
  audioMimeType?: string;  // New: For Playback
  timestamp: number;
}

export interface GeminiResponseSchema {
  name: string;
  title: string;
  summary: string;
  mood: Mood;
  keywords: string[];
}