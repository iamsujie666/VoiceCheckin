import React from 'react';
import { VoiceCardData, Mood } from '../types';

interface CardProps {
  data: VoiceCardData;
}

const moodTranslations: Record<Mood, string> = {
  [Mood.Passionate]: "热情 🔥",
  [Mood.Calm]: "冷静 🧊",
  [Mood.Humorous]: "幽默 😂",
  [Mood.Professional]: "专业 👔",
  [Mood.Energetic]: "活力 ⚡",
  [Mood.Urgent]: "急切 🚨"
};

const getMoodStyles = (mood: Mood) => {
  switch (mood) {
    case Mood.Passionate:
      return 'bg-gradient-to-br from-red-500 to-red-700 shadow-red-500/50';
    case Mood.Calm:
      return 'bg-gradient-to-br from-blue-500 to-cyan-600 shadow-blue-500/50';
    case Mood.Humorous:
      return 'bg-gradient-to-br from-yellow-400 to-orange-500 shadow-yellow-500/50 text-black';
    case Mood.Energetic:
      return 'bg-gradient-to-br from-orange-500 to-pink-600 shadow-orange-500/50';
    case Mood.Urgent:
      return 'bg-gradient-to-br from-pink-600 to-purple-700 shadow-pink-500/50';
    case Mood.Professional:
    default:
      return 'bg-gradient-to-br from-slate-600 to-slate-800 shadow-slate-500/50';
  }
};

const Card: React.FC<CardProps> = ({ data }) => {
  const styles = getMoodStyles(data.mood);
  const isDarkText = data.mood === Mood.Humorous; // Yellow background needs dark text
  const moodLabel = moodTranslations[data.mood] || data.mood;

  return (
    <div className={`
      relative p-6 rounded-2xl shadow-xl backdrop-blur-sm 
      transform transition-all duration-300 hover:scale-105
      animate-pop-in
      ${styles}
    `}>
      {/* Badge */}
      <div className={`
        absolute top-4 right-4 text-xs font-bold px-2 py-1 rounded-full uppercase tracking-wider opacity-80
        ${isDarkText ? 'bg-black/10 text-black' : 'bg-white/20 text-white'}
      `}>
        {moodLabel}
      </div>

      {/* Content */}
      <div className={`${isDarkText ? 'text-gray-900' : 'text-white'}`}>
        <h2 className="text-3xl font-bold mb-1 truncate">{data.name}</h2>
        <p className={`text-sm font-medium mb-4 uppercase tracking-wide opacity-80`}>
          {data.title}
        </p>
        
        <div className={`
          p-4 rounded-xl text-lg font-medium leading-relaxed
          ${isDarkText ? 'bg-white/40' : 'bg-black/20'}
        `}>
          "{data.summary}"
        </div>
      </div>
    </div>
  );
};

export default Card;