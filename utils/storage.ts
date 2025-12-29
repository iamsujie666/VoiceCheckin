import { VoiceCardData } from '../types';

const STORAGE_KEY = 'voicetag_cards_history';

export const saveCardToStorage = (card: VoiceCardData) => {
  try {
    const existing = getCardsFromStorage();
    // Prepend new card. 
    // IMPORTANT: Storing audio strings (Base64) uses a lot of space. 
    // Reduced limit to 20 to avoid exceeding localStorage quota (typically 5MB).
    const updated = [card, ...existing].slice(0, 20);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.warn("Storage save failed. LocalStorage might be full.", e);
  }
};

export const getCardsFromStorage = (): VoiceCardData[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
};