export const MAX_PERSONALITY_WORDS = 20000;

export const GENDER_OPTIONS = ['Male', 'Female', 'Non-binary', 'Other'];

export const RELATIONSHIP_GROUPS = [
  {
    label: 'Family',
    options: [
      'Father', 'Mother', 'Brother', 'Sister', 'Son', 'Daughter',
      'Husband', 'Wife', 'Uncle', 'Aunt', 'Cousin', 'Grandfather', 'Grandmother',
    ],
  },
  {
    label: 'Friends',
    options: [
      'Male Friend', 'Female Friend', 'Best Friend', 'Childhood Friend',
      'School Friend', 'Online Friend',
    ],
  },
  {
    label: 'Other',
    options: ['Colleague', 'Mentor', 'Companion'],
  },
];

export const GROUP_SUGGESTIONS = [
  { name: 'My Family', emoji: '👨‍👩‍👧‍👦', color: '#3b82f6' },
  { name: 'My Friends', emoji: '🤝', color: '#10b981' },
  { name: 'Best Friends', emoji: '🌟', color: '#f59e0b' },
  { name: 'Work Colleagues', emoji: '💼', color: '#6366f1' },
  { name: 'University Friends', emoji: '🎓', color: '#8b5cf6' },
  { name: 'AI Companions', emoji: '🤖', color: '#ec4899' },
];

export const VOICE_MODEL_HINT =
  'For best results, upload 1–5 minutes of clear, single-speaker audio with minimal background noise.';

