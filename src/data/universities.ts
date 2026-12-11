export interface NigerianInstitution {
  name: string;
  short: string;
  state: string;
  type: 'Federal University' | 'State University' | 'Private University' | 'Polytechnic';
  domains: string[];
}

export const NIGERIAN_INSTITUTIONS: NigerianInstitution[] = [
  { name: 'University of Lagos', short: 'UNILAG', state: 'Lagos', type: 'Federal University', domains: ['unilag.edu.ng', 'live.unilag.edu.ng'] },
  { name: 'University of Ibadan', short: 'UI', state: 'Oyo', type: 'Federal University', domains: ['ui.edu.ng', 'stu.ui.edu.ng'] },
  { name: 'Obafemi Awolowo University', short: 'OAU', state: 'Osun', type: 'Federal University', domains: ['oauife.edu.ng', 'student.oauife.edu.ng'] },
  { name: 'University of Ilorin', short: 'UNILORIN', state: 'Kwara', type: 'Federal University', domains: ['unilorin.edu.ng', 'students.unilorin.edu.ng'] },
  { name: 'Federal University of Technology, Akure', short: 'FUTA', state: 'Ondo', type: 'Federal University', domains: ['futa.edu.ng'] },
  { name: 'Ahmadu Bello University, Zaria', short: 'ABU', state: 'Kaduna', type: 'Federal University', domains: ['abu.edu.ng'] },
  { name: 'University of Nigeria, Nsukka', short: 'UNN', state: 'Enugu', type: 'Federal University', domains: ['unn.edu.ng'] },
  { name: 'Covenant University', short: 'CU', state: 'Ogun', type: 'Private University', domains: ['covenantuniversity.edu.ng', 'stu.cu.edu.ng'] },
  { name: 'Federal University of Technology, Owerri', short: 'FUTO', state: 'Imo', type: 'Federal University', domains: ['futo.edu.ng'] },
  { name: 'Federal University of Technology, Minna', short: 'FUTMINNA', state: 'Niger', type: 'Federal University', domains: ['futminna.edu.ng', 'st.futminna.edu.ng'] },
  { name: 'University of Benin', short: 'UNIBEN', state: 'Edo', type: 'Federal University', domains: ['uniben.edu', 'eng.uniben.edu'] },
  { name: 'University of Port Harcourt', short: 'UNIPORT', state: 'Rivers', type: 'Federal University', domains: ['uniport.edu.ng'] },
  { name: 'Nnamdi Azikiwe University, Awka', short: 'UNIZIK', state: 'Anambra', type: 'Federal University', domains: ['unizik.edu.ng', 'stu.unizik.edu.ng'] },
  { name: 'Federal University of Agriculture, Abeokuta', short: 'FUNAAB', state: 'Ogun', type: 'Federal University', domains: ['funaab.edu.ng', 'student.funaab.edu.ng'] },
  { name: 'Bayero University, Kano', short: 'BUK', state: 'Kano', type: 'Federal University', domains: ['buk.edu.ng'] },
  { name: 'Abubakar Tafawa Balewa University, Bauchi', short: 'ATBU', state: 'Bauchi', type: 'Federal University', domains: ['atbu.edu.ng'] },
  { name: 'Federal University of Petroleum Resources, Effurun', short: 'FUPRE', state: 'Delta', type: 'Federal University', domains: ['fupre.edu.ng'] },
  { name: 'University of Uyo', short: 'UNIUYO', state: 'Akwa Ibom', type: 'Federal University', domains: ['uniuyo.edu.ng'] },
  { name: 'University of Maiduguri', short: 'UNIMAID', state: 'Borno', type: 'Federal University', domains: ['unimaid.edu.ng'] },
  { name: 'University of Jos', short: 'UNIJOS', state: 'Plateau', type: 'Federal University', domains: ['unijos.edu.ng'] },
  { name: 'University of Abuja', short: 'UNIABUJA', state: 'FCT', type: 'Federal University', domains: ['uniabuja.edu.ng'] },
  { name: 'Michael Okpara University of Agriculture, Umudike', short: 'MOUAU', state: 'Abia', type: 'Federal University', domains: ['mouau.edu.ng'] },
  { name: 'Federal University Oye-Ekiti', short: 'FUOYE', state: 'Ekiti', type: 'Federal University', domains: ['fuoye.edu.ng'] },
  { name: 'Lagos State University', short: 'LASU', state: 'Lagos', type: 'State University', domains: ['lasu.edu.ng', 'st.lasu.edu.ng'] },
  { name: 'Ladoke Akintola University of Technology', short: 'LAUTECH', state: 'Oyo', type: 'State University', domains: ['lautech.edu.ng', 'student.lautech.edu.ng'] },
  { name: 'Rivers State University', short: 'RSU', state: 'Rivers', type: 'State University', domains: ['ust.edu.ng', 'rsu.edu.ng'] },
  { name: 'Olabisi Onabanjo University', short: 'OOU', state: 'Ogun', type: 'State University', domains: ['oouagoiwoye.edu.ng'] },
  { name: 'Kwara State University', short: 'KWASU', state: 'Kwara', type: 'State University', domains: ['kwasu.edu.ng'] },
  { name: 'Enugu State University of Science and Technology', short: 'ESUT', state: 'Enugu', type: 'State University', domains: ['esut.edu.ng'] },
  { name: 'Landmark University', short: 'LMU', state: 'Kwara', type: 'Private University', domains: ['lmu.edu.ng'] },
  { name: 'Afe Babalola University, Ado-Ekiti', short: 'ABUAD', state: 'Ekiti', type: 'Private University', domains: ['abuad.edu.ng'] },
  { name: 'Babcock University', short: 'BABCOCK', state: 'Ogun', type: 'Private University', domains: ['babcock.edu.ng'] },
  { name: 'Nile University of Nigeria', short: 'NILE', state: 'FCT', type: 'Private University', domains: ['nileuniversity.edu.ng'] },
  { name: 'Pan-Atlantic University', short: 'PAU', state: 'Lagos', type: 'Private University', domains: ['pau.edu.ng'] },
  { name: 'Yaba College of Technology', short: 'YABATECH', state: 'Lagos', type: 'Polytechnic', domains: ['yabatech.edu.ng'] },
  { name: 'Federal Polytechnic, Ilaro', short: 'FPI', state: 'Ogun', type: 'Polytechnic', domains: ['federalpolyilaro.edu.ng'] },
  { name: 'Kaduna Polytechnic', short: 'KADPOLY', state: 'Kaduna', type: 'Polytechnic', domains: ['kadunapolytechnic.edu.ng'] },
  { name: 'The Polytechnic, Ibadan', short: 'POLYIBADAN', state: 'Oyo', type: 'Polytechnic', domains: ['polyibadan.edu.ng'] },
  { name: 'Auchi Polytechnic', short: 'AUCHIPOLY', state: 'Edo', type: 'Polytechnic', domains: ['auchipoly.edu.ng'] },
  { name: 'Federal Polytechnic, Nekede', short: 'FPNO', state: 'Imo', type: 'Polytechnic', domains: ['fpno.edu.ng'] },
];

export const ENGINEERING_DISCIPLINES = [
  'Electrical & Electronic Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Computer Engineering',
  'Chemical Engineering',
  'Petroleum Engineering',
  'Mechatronics Engineering',
  'Agricultural & Biosystems Engineering',
  'Metallurgical & Materials Engineering',
  'Industrial & Production Engineering',
  'Systems Engineering',
  'Marine Engineering',
  'Aerospace & Aeronautical Engineering',
  'Biomedical Engineering',
  'Telecommunications Engineering',
  'Mining Engineering',
] as const;

export const LEVELS = ['100L', '200L', '300L', '400L', '500L', 'Graduate'] as const;
export const ENGINEERING_LEVELS = LEVELS;

export function isNigerianAcademicEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return clean.endsWith('.edu.ng') || clean.endsWith('@uniben.edu') || clean.endsWith('.uniben.edu');
}
