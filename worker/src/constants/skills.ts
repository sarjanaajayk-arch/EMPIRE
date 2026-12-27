export const BEAUTY_SKILL_CATEGORIES: { category: string; skills: string[] }[] = [
  {
    category: 'Hair & Barbering',
    skills: [
      'Hair Cutting',
      'Beard Styling',
      'Hair Color',
      'Shaving',
      'Head Massage',
      'Hair Treatment',
      'Keratin Treatment',
      'Kids Haircut',
      'Hair Styling',
      'Beard Trim',
      'Hair Smoothening',
      'Hair Spa',
    ],
  },
  {
    category: 'Beauty & Skin',
    skills: [
      'Facial',
      'Threading',
      'Waxing',
      'Cleanup',
      'De-Tan',
      'Bridal Makeup',
      'Party Makeup',
      'Saree Draping',
    ],
  },
  {
    category: 'Nails & Spa',
    skills: [
      'Manicure',
      'Pedicure',
      'Gel Nails',
      'Nail Art',
      'Body Polishing',
    ],
  },
];

export const ALL_PREDEFINED_SKILLS: string[] = BEAUTY_SKILL_CATEGORIES.flatMap(
  (group) => group.skills,
);

/**
 * Default pre-selected skills on Step 2 (Skill Matrix) to reduce manual tapping
 * for new workers. Users can freely toggle any skill on or off.
 */
export const DEFAULT_SELECTED_SKILLS: string[] = [
  'Hair Cutting',
  'Beard Styling',
  'Hair Color',
  'Shaving',
  'Kids Haircut',
  'Hair Styling',
  'Beard Trim',
  'Facial',
  'Threading',
  'Saree Draping',
  'Pedicure',
];

export const HYDERABAD_POPULAR_AREAS = [
  { label: 'Banjara Hills', lat: 17.4126, lng: 78.4482 },
  { label: 'Jubilee Hills', lat: 17.4312, lng: 78.4071 },
  { label: 'Madhapur', lat: 17.4483, lng: 78.3915 },
  { label: 'Gachibowli', lat: 17.4401, lng: 78.3489 },
  { label: 'Kondapur', lat: 17.4622, lng: 78.3568 },
  { label: 'Hitech City', lat: 17.4435, lng: 78.3772 },
  { label: 'Dabeerpura', lat: 17.3679, lng: 78.4878 },
  { label: 'Abids', lat: 17.3894, lng: 78.4785 },
  { label: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
  { label: 'Kukatpally', lat: 17.4948, lng: 78.3996 },
  { label: 'Ameerpet', lat: 17.4375, lng: 78.4482 },
  { label: 'Somajiguda', lat: 17.4241, lng: 78.4586 },
];

export const RADIUS_MIN_KM = 1;
export const RADIUS_MAX_KM = 20;
export const MAX_WORK_ZONES = 3;
export const MAX_CERTIFICATIONS = 6;
export const MAX_WORKER_AGE = 100;
