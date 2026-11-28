import { Batch, DailyStudyMetric, LectureItem, WorkspaceState } from '../types/batch';

export const BATCH_ACCENT_PRESETS = [
  { label: 'Indigo', value: '#6366f1' },
  { label: 'Cyan', value: '#06b6d4' },
  { label: 'Emerald', value: '#10b981' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Rose', value: '#f43f5e' },
  { label: 'Violet', value: '#8b5cf6' },
] as const;

export function generate30DayStudyMetrics(): DailyStudyMetric[] {
  const days: DailyStudyMetric[] = [];
  const today = new Date();

  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const isoDate = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const step = 29 - i; // 0 to 29

    // Deterministic, realistic upward study progression with weekend dips/spikes
    const dayOfWeek = d.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const wave = Math.sin(step * 0.65) * 18 + Math.cos(step * 1.1) * 12;
    const lectureMinutes = Math.max(
      25,
      Math.round((isWeekend ? 115 : 78) + step * 1.2 + wave)
    );

    const batchCompletionPct = Math.min(
      100,
      Math.round(8 + step * 1.15 + Math.sin(step * 0.35) * 1.5)
    );

    const avgDppScore = Math.min(
      96,
      Math.round(58 + step * 1.05 + Math.sin(step * 0.8) * 4.2)
    );

    const lecturesCompleted = step % 3 === 0 ? 2 : step % 5 === 0 ? 0 : 1;

    days.push({
      date: isoDate,
      label,
      lectureMinutes,
      batchCompletionPct,
      avgDppScore,
      lecturesCompleted,
    });
  }

  return days;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function computeBatchStats(batch: Batch): {
  subjectCount: number;
  chapterCount: number;
  lectureCount: number;
  watchedCount: number;
  notesCount: number;
  dppCount: number;
  progressPercent: number;
  totalDurationSec: number;
} {
  let chapterCount = 0;
  let lectureCount = 0;
  let watchedCount = 0;
  let notesCount = 0;
  let dppCount = 0;
  let totalDurationSec = 0;

  for (const subj of batch.subjects) {
    chapterCount += subj.chapters.length;
    for (const ch of subj.chapters) {
      lectureCount += ch.lectures.length;
      notesCount += ch.notes.length;
      dppCount += ch.dpps.length;
      for (const lec of ch.lectures) {
        totalDurationSec += lec.durationSec;
        if (lec.watched) watchedCount += 1;
      }
    }
  }

  return {
    subjectCount: batch.subjects.length,
    chapterCount,
    lectureCount,
    watchedCount,
    notesCount,
    dppCount,
    progressPercent: lectureCount > 0 ? Math.round((watchedCount / lectureCount) * 100) : 0,
    totalDurationSec,
  };
}

export function findLectureLocation(
  batches: Batch[],
  batchId: string,
  lectureId: string
): {
  batch: Batch;
  subjectId: string;
  subjectName: string;
  chapterId: string;
  chapterTitle: string;
  lecture: LectureItem;
} | null {
  const batch = batches.find((b) => b.id === batchId);
  if (!batch) return null;
  for (const subj of batch.subjects) {
    for (const ch of subj.chapters) {
      const lecture = ch.lectures.find((l) => l.id === lectureId);
      if (lecture) {
        return {
          batch,
          subjectId: subj.id,
          subjectName: subj.name,
          chapterId: ch.id,
          chapterTitle: ch.title,
          lecture,
        };
      }
    }
  }
  return null;
}

export function createSampleWorkspace(): WorkspaceState {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();
  const hrsAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

  return {
    version: 2,
    lastWatched: {
      batchId: 'batch-arjuna-jee',
      subjectId: 'subj-arjuna-phy',
      chapterId: 'ch-arjuna-elec',
      lectureId: 'lec-phy-2',
    },
    timestampNotes: [
      {
        id: 'tn-1',
        batchId: 'batch-arjuna-jee',
        lectureId: 'lec-phy-1',
        lectureTitle: 'Lec 01: Coulomb Law & Electric Field Superposition',
        batchTitle: 'Arjuna JEE 2026 — Physics & Math Core',
        timeSec: 845,
        text: 'Superposition holds linearly for point charges; vector symmetry cancels perpendicular components on axial rings.',
        createdAt: hrsAgo(3),
      },
      {
        id: 'tn-2',
        batchId: 'batch-lakshya-chem',
        lectureId: 'lec-chem-1',
        lectureTitle: 'Lec 01: SN1 vs SN2 Stereochemistry & Carbocation Rearrangement',
        batchTitle: 'Lakshya NEET & Chem Mastery 2026',
        timeSec: 1210,
        text: 'Polar aprotic solvents (DMSO, acetone) accelerate SN2 by leaving the nucleophile unsolvated.',
        createdAt: hrsAgo(6),
      },
    ],
    batches: [
      {
        id: 'batch-arjuna-jee',
        title: 'Arjuna JEE 2026 — Physics & Math Core',
        subtitle: 'Complete Class 11–12 Mechanics, Electrostatics, Optics & Calculus track with daily DPPs.',
        exam: 'JEE',
        level: 'Class 12 · Target 2026',
        language: 'English / Hinglish',
        coverImage: '/src/assets/images/course_physics_optics_1795792266938.jpg',
        enrolled: true,
        accentColor: '#6366f1',
        createdAt: hrsAgo(72),
        updatedAt: minsAgo(15),
        announcements: [
          {
            id: 'ann-1',
            title: 'Week 04 Electrostatics & Optics Schedule Published',
            body: 'New DPP sheets (DPP-03 and DPP-04) with complete step-by-step solutions are now active under Ray & Wave Optics.',
            createdAt: hrsAgo(5),
            pinned: true,
          },
          {
            id: 'ann-2',
            title: 'Sunday Doubt & Formula Revision Session',
            body: 'Review the Gauss Law symmetry checklist and practice numericals before attempting the timed DPP quiz.',
            createdAt: hrsAgo(26),
          },
        ],
        subjects: [
          {
            id: 'subj-arjuna-phy',
            name: 'Physics',
            faculty: 'Prof. A. Verma',
            chapters: [
              {
                id: 'ch-arjuna-elec',
                index: 1,
                title: 'Ch 01: Electrostatics & Gauss Law',
                lectures: [
                  {
                    id: 'lec-phy-1',
                    index: 1,
                    title: 'Lec 01: Coulomb Law & Electric Field Superposition',
                    instructor: 'Prof. A. Verma',
                    durationSec: 4680,
                    streamUrl: 'https://cdn.vidcloud-study.local/jee/physics/elec-01-coulomb.m3u8',
                    qualityOptions: ['1080p', '720p', '480p', '360p'],
                    watched: true,
                    watchedSeconds: 4680,
                    bookmarked: true,
                    scheduledLabel: 'Completed',
                    keyTopics: [
                      'Coulomb inverse-square law in vector form',
                      'Continuous linear & ring charge integration',
                      'Null-point equilibrium problems',
                    ],
                    updatedAt: hrsAgo(4),
                  },
                  {
                    id: 'lec-phy-2',
                    index: 2,
                    title: 'Lec 02: Electric Flux & Gauss Law Applications',
                    instructor: 'Prof. A. Verma',
                    durationSec: 4920,
                    streamUrl: 'https://cdn.vidcloud-study.local/jee/physics/elec-02-gauss.m3u8',
                    qualityOptions: ['1080p', '720p', '480p', '360p'],
                    watched: false,
                    watchedSeconds: 1840,
                    bookmarked: true,
                    scheduledLabel: 'Today · 16:00',
                    keyTopics: [
                      'Area vector & flux through open/closed surfaces',
                      'Spherical, cylindrical & planar Gaussian shells',
                      'Cavity field inside uniformly charged spheres',
                    ],
                    updatedAt: minsAgo(25),
                  },
                  {
                    id: 'lec-phy-3',
                    index: 3,
                    title: 'Lec 03: Electrostatic Potential & Dipole Torque',
                    instructor: 'Prof. A. Verma',
                    durationSec: 4380,
                    streamUrl: 'https://cdn.vidcloud-study.local/jee/physics/elec-03-potential.m3u8',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: false,
                    scheduledLabel: 'Tomorrow · 16:00',
                    keyTopics: [
                      'Potential gradient E = -∇V',
                      'Equipotential surfaces & work done',
                      'Dipole in uniform and non-uniform fields',
                    ],
                    updatedAt: minsAgo(15),
                  },
                ],
                notes: [
                  {
                    id: 'note-phy-1',
                    title: 'Electrostatics Lecture 01–02 Board Notes',
                    type: 'Lecture Notes',
                    pages: 24,
                    url: 'https://cdn.vidcloud-study.local/notes/electrostatics-lec01-02.pdf',
                    summaryPoints: [
                      'Electric field lines never form closed loops in electrostatics because curl(E) = 0.',
                      'Net flux through any closed surface depends solely on enclosed charge q_in / ε₀, independent of external charges.',
                      'Inside a uniformly charged non-conducting sphere of radius R, E(r) = (ρr) / (3ε₀) scales linearly with r.',
                    ],
                    formulas: [
                      'F = (1 / 4πε₀) · (q₁q₂ / r²) r̂',
                      'Φ_E = ∮ E · dA = q_enc / ε₀',
                      'E_ring(x) = (kQx) / (R² + x²)^(3/2)',
                    ],
                    updatedAt: hrsAgo(3),
                  },
                  {
                    id: 'note-phy-2',
                    title: 'Gauss Symmetry & Field Formula Sheet',
                    type: 'Formula Sheet',
                    pages: 4,
                    url: 'https://cdn.vidcloud-study.local/notes/gauss-formula-sheet.pdf',
                    summaryPoints: [
                      'Infinite line charge λ: E = λ / (2πε₀r).',
                      'Infinite non-conducting sheet σ: E = σ / (2ε₀).',
                      'Conducting surface just outside: E = σ / ε₀.',
                    ],
                    formulas: [
                      'U = -p · E',
                      'V_dipole = (kp cosθ) / r²',
                      'ΔV = -∫ E · dr',
                    ],
                    updatedAt: hrsAgo(8),
                  },
                ],
                dpps: [
                  {
                    id: 'dpp-phy-1',
                    title: 'DPP 01: Coulomb Law & Gauss Flux',
                    difficulty: 'Moderate',
                    updatedAt: hrsAgo(2),
                    questions: [
                      {
                        id: 'q-phy-1',
                        prompt:
                          'A point charge +q is placed at the center of a cube of side a. What is the electric flux passing through one single face of the cube?',
                        options: ['q / ε₀', 'q / (4ε₀)', 'q / (6ε₀)', 'q / (8ε₀)'],
                        correctIndex: 2,
                        explanation:
                          'By Gauss Law, total flux through all 6 symmetric faces is q / ε₀. Therefore, flux through one face is q / (6ε₀).',
                      },
                      {
                        id: 'q-phy-2',
                        prompt:
                          'Inside a hollow uniformly charged spherical shell of radius R and total charge Q, the electric field at distance r < R from the center is:',
                        options: ['kQ / r²', 'kQ / R²', 'Zero', 'kQr / R³'],
                        correctIndex: 2,
                        explanation:
                          'A spherical Gaussian surface of radius r < R encloses zero charge, so by spherical symmetry E = 0 everywhere inside.',
                      },
                      {
                        id: 'q-phy-3',
                        prompt:
                          'At what axial distance x from the center of a uniformly charged ring of radius R does the electric field attain its maximum magnitude?',
                        options: ['x = R', 'x = R / √2', 'x = R / 2', 'x = √2 R'],
                        correctIndex: 1,
                        explanation:
                          'Differentiating E(x) = kQx / (R² + x²)^(3/2) with respect to x and setting dE/dx = 0 gives x = ±R / √2.',
                      },
                    ],
                  },
                ],
              },
              {
                id: 'ch-arjuna-optics',
                index: 2,
                title: 'Ch 02: Ray & Wave Optics',
                lectures: [
                  {
                    id: 'lec-phy-4',
                    index: 1,
                    title: 'Lec 01: Refraction at Curved Surfaces & Lens Maker Formula',
                    instructor: 'Prof. A. Verma',
                    durationSec: 4140,
                    streamUrl: 'https://cdn.vidcloud-study.local/jee/physics/optics-01-lens.m3u8',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: false,
                    scheduledLabel: 'Today · 18:30',
                    keyTopics: [
                      'Sign convention for spherical mirrors and lenses',
                      'Thin lens combinations and silvered lens',
                      'Minimum deviation in symmetric prisms',
                    ],
                    updatedAt: hrsAgo(6),
                  },
                ],
                notes: [
                  {
                    id: 'note-phy-3',
                    title: 'Ray Optics Sign Convention & Prism Summary',
                    type: 'Mind Map',
                    pages: 6,
                    url: 'https://cdn.vidcloud-study.local/notes/ray-optics-mindmap.pdf',
                    summaryPoints: [
                      'All distances are measured from the optical center or pole along the direction of incident light as positive.',
                      'At minimum deviation δ_m, angle of incidence equals angle of emergence (i = e) and r₁ = r₂ = A/2.',
                    ],
                    formulas: [
                      'n₂/v - n₁/u = (n₂ - n₁)/R',
                      '1/f = (n - 1)(1/R₁ - 1/R₂)',
                      'n = sin((A + δ_m)/2) / sin(A/2)',
                    ],
                    updatedAt: hrsAgo(7),
                  },
                ],
                dpps: [
                  {
                    id: 'dpp-phy-2',
                    title: 'DPP 02: Thin Lenses & Prism Deviation',
                    difficulty: 'Advanced',
                    updatedAt: hrsAgo(5),
                    questions: [
                      {
                        id: 'q-opt-1',
                        prompt:
                          'An equiconvex lens of focal length f in air (n = 1.5) is cut into two identical plano-convex lenses perpendicular to the principal axis. What is the focal length of each half?',
                        options: ['f / 2', 'f', '2f', '4f'],
                        correctIndex: 2,
                        explanation:
                          'Initially 1/f = (1.5 - 1)(2/R) = 1/R. For a plano-convex half, 1/f′ = (1.5 - 1)(1/R - 0) = 1/(2R), so f′ = 2f.',
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            id: 'subj-arjuna-math',
            name: 'Mathematics',
            faculty: 'Prof. R. Kapoor',
            chapters: [
              {
                id: 'ch-arjuna-calc',
                index: 1,
                title: 'Ch 01: Definite Integration & Area Under Curves',
                lectures: [
                  {
                    id: 'lec-math-1',
                    index: 1,
                    title: 'Lec 01: King Property, Symmetry & Reduction Integrals',
                    instructor: 'Prof. R. Kapoor',
                    durationSec: 4560,
                    streamUrl: 'https://cdn.vidcloud-study.local/jee/math/calc-01-definite.m3u8',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: true,
                    watchedSeconds: 4560,
                    bookmarked: false,
                    keyTopics: [
                      '∫[a,b] f(x)dx = ∫[a,b] f(a+b-x)dx (King Property)',
                      'Leibniz differentiation under the integral sign',
                      'Wallis formula & periodic bounds',
                    ],
                    updatedAt: hrsAgo(12),
                  },
                ],
                notes: [
                  {
                    id: 'note-math-1',
                    title: 'Definite Integral Properties Reference',
                    type: 'Formula Sheet',
                    pages: 5,
                    url: 'https://cdn.vidcloud-study.local/notes/definite-integrals.pdf',
                    summaryPoints: [
                      'Always check even/odd symmetry when limits are [-a, a].',
                      'Use Newton-Leibniz rule whenever limits depend on the differentiating variable.',
                    ],
                    formulas: [
                      '∫[-a,a] f(x)dx = 2∫[0,a] f(x)dx (if even)',
                      'd/dx ∫[g(x),h(x)] f(t)dt = f(h(x))h′(x) - f(g(x))g′(x)',
                    ],
                    updatedAt: hrsAgo(11),
                  },
                ],
                dpps: [
                  {
                    id: 'dpp-math-1',
                    title: 'DPP 01: King Property & Leibniz Rule',
                    difficulty: 'Moderate',
                    updatedAt: hrsAgo(10),
                    questions: [
                      {
                        id: 'q-math-1',
                        prompt: 'Evaluate I = ∫[0, π/2] (sin x) / (sin x + cos x) dx.',
                        options: ['π / 2', 'π / 4', 'π / 8', '1'],
                        correctIndex: 1,
                        explanation:
                          'Applying f(π/2 - x) swaps sin x and cos x. Adding I + I gives 2I = ∫[0, π/2] 1 dx = π/2, hence I = π/4.',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'batch-lakshya-chem',
        title: 'Lakshya NEET & Chem Mastery 2026',
        subtitle: 'Organic reaction mechanisms, coordination chemistry, and human physiology lecture sequence.',
        exam: 'NEET',
        level: 'Class 12 · Dropper & Regular',
        language: 'English',
        coverImage: '/src/assets/images/course_chemistry_molecular_1795792267767.jpg',
        enrolled: true,
        accentColor: '#10b981',
        createdAt: hrsAgo(54),
        updatedAt: minsAgo(40),
        announcements: [
          {
            id: 'ann-chem-1',
            title: 'Organic Mechanism Flowchart Uploaded',
            body: 'Download the SN1/SN2/E1/E2 decision matrix sheet inside Chapter 01 Notes.',
            createdAt: hrsAgo(9),
            pinned: true,
          },
        ],
        subjects: [
          {
            id: 'subj-chem-org',
            name: 'Organic Chemistry',
            faculty: 'Dr. M. Nair',
            chapters: [
              {
                id: 'ch-chem-sn',
                index: 1,
                title: 'Ch 01: Haloalkanes & Substitution Mechanisms',
                lectures: [
                  {
                    id: 'lec-chem-1',
                    index: 1,
                    title: 'Lec 01: SN1 vs SN2 Stereochemistry & Carbocation Rearrangement',
                    instructor: 'Dr. M. Nair',
                    durationSec: 3960,
                    streamUrl: 'https://cdn.vidcloud-study.local/neet/chem/org-01-sn1-sn2.m3u8',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: true,
                    watchedSeconds: 3960,
                    bookmarked: true,
                    keyTopics: [
                      'Walden inversion in SN2 vs racemization in SN1',
                      '1,2-hydride and methyl shifts in carbocations',
                      'Polar protic vs polar aprotic solvent effects',
                    ],
                    updatedAt: hrsAgo(6),
                  },
                  {
                    id: 'lec-chem-2',
                    index: 2,
                    title: 'Lec 02: E1, E2 Elimination & Zaitsev vs Hofmann Products',
                    instructor: 'Dr. M. Nair',
                    durationSec: 3720,
                    streamUrl: 'https://cdn.vidcloud-study.local/neet/chem/org-02-elimination.m3u8',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: false,
                    scheduledLabel: 'Today · 19:00',
                    keyTopics: [
                      'Anti-periplanar geometry requirement in E2',
                      'Bulky base (t-BuOK) favoring Hofmann alkene',
                      'Competition between substitution & elimination',
                    ],
                    updatedAt: minsAgo(40),
                  },
                ],
                notes: [
                  {
                    id: 'note-chem-1',
                    title: 'SN1 / SN2 / E1 / E2 Comparison Matrix',
                    type: 'Lecture Notes',
                    pages: 14,
                    url: 'https://cdn.vidcloud-study.local/notes/sn1-sn2-matrix.pdf',
                    summaryPoints: [
                      'SN2 rate = k[R-X][Nu⁻], 100% inversion of configuration, fastest for methyl and 1° substrates.',
                      'SN1 rate = k[R-X], carbocation intermediate allows rearrangement, fastest for 3° and benzylic/allylic.',
                    ],
                    formulas: [
                      'Rate(SN2) ∝ [Substrate][Nucleophile]',
                      'Rate(SN1) ∝ [Substrate] (Carbocation stability: 3° > 2° > 1°)',
                    ],
                    updatedAt: hrsAgo(6),
                  },
                ],
                dpps: [
                  {
                    id: 'dpp-chem-1',
                    title: 'DPP 01: Substitution & Solvent Selectivity',
                    difficulty: 'Moderate',
                    updatedAt: hrsAgo(5),
                    questions: [
                      {
                        id: 'q-chem-1',
                        prompt:
                          'Which substrate undergoes SN2 displacement fastest with NaCN in DMSO?',
                        options: ['(CH₃)₃C-Br', '(CH₃)₂CH-Br', 'CH₃CH₂-Br', 'CH₃-Br'],
                        correctIndex: 3,
                        explanation:
                          'SN2 reactions are governed by steric hindrance at the electrophilic carbon; CH₃-Br has the least steric crowding.',
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            id: 'subj-neet-bio',
            name: 'Biology',
            faculty: 'Dr. S. Kulkarni',
            chapters: [
              {
                id: 'ch-bio-gen',
                index: 1,
                title: 'Ch 01: Molecular Basis of Inheritance',
                lectures: [
                  {
                    id: 'lec-bio-1',
                    index: 1,
                    title: 'Lec 01: DNA Replication Forks, Leading & Lagging Strands',
                    instructor: 'Dr. S. Kulkarni',
                    durationSec: 4080,
                    streamUrl: 'https://cdn.vidcloud-study.local/neet/bio/gen-01-replication.m3u8',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: false,
                    scheduledLabel: 'Tomorrow · 11:00',
                    keyTopics: [
                      'Semiconservative proof by Meselson & Stahl',
                      'DNA Polymerase III 5′→3′ synthesis & Okazaki fragments',
                      'Helicase, Primase & DNA Ligase coordination',
                    ],
                    updatedAt: hrsAgo(14),
                  },
                ],
                notes: [
                  {
                    id: 'note-bio-1',
                    title: 'DNA Replication Enzymes Diagram Pack',
                    type: 'Mind Map',
                    pages: 8,
                    url: 'https://cdn.vidcloud-study.local/notes/dna-replication.pdf',
                    summaryPoints: [
                      'DNA synthesis always proceeds in the 5′ → 3′ direction.',
                      'Topoisomerase (DNA gyrase in prokaryotes) relieves supercoiling ahead of the replication fork.',
                    ],
                    formulas: ['Chargaff Rule: [A] = [T] and [G] = [C] in dsDNA'],
                    updatedAt: hrsAgo(13),
                  },
                ],
                dpps: [],
              },
            ],
          },
        ],
      },
      {
        id: 'batch-apex-math',
        title: 'Apex Vector Algebra & Differential Calculus',
        subtitle: 'Intensive problem-solving bootcamp on vectors, 3D geometry, matrices, and differential equations.',
        exam: 'Foundation',
        level: 'Class 11–12 · Problem Lab',
        language: 'English',
        coverImage: '/src/assets/images/course_math_calculus_1795792268280.jpg',
        enrolled: false,
        accentColor: '#f59e0b',
        createdAt: hrsAgo(48),
        updatedAt: hrsAgo(2),
        announcements: [
          {
            id: 'ann-apex-1',
            title: '3D Geometry Visualization Pack Added',
            body: 'Skew-line shortest distance derivations and plane intersection worksheets are now live.',
            createdAt: hrsAgo(10),
          },
        ],
        subjects: [
          {
            id: 'subj-apex-math',
            name: 'Mathematics',
            faculty: 'Prof. R. Kapoor',
            chapters: [
              {
                id: 'ch-apex-vec',
                index: 1,
                title: 'Ch 01: Vectors & 3D Skew Lines',
                lectures: [
                  {
                    id: 'lec-vec-1',
                    index: 1,
                    title: 'Lec 01: Scalar Triple Product & Coplanarity Conditions',
                    instructor: 'Prof. R. Kapoor',
                    durationSec: 3600,
                    streamUrl: 'https://cdn.vidcloud-study.local/foundation/math/vec-01-stp.m3u8',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: false,
                    keyTopics: [
                      'Geometric volume of a parallelepiped |[a b c]|',
                      'Shortest distance between two non-parallel skew lines',
                      'Vector triple product a × (b × c) expansion',
                    ],
                    updatedAt: hrsAgo(2),
                  },
                ],
                notes: [
                  {
                    id: 'note-vec-1',
                    title: '3D Planes & Skew Lines Formula Sheet',
                    type: 'Formula Sheet',
                    pages: 3,
                    url: 'https://cdn.vidcloud-study.local/notes/3d-vectors-formulas.pdf',
                    summaryPoints: [
                      'Three vectors are coplanar if and only if their scalar triple product [a b c] = 0.',
                      'Shortest distance between r = a₁ + λb₁ and r = a₂ + μb₂ is |((a₂ - a₁) · (b₁ × b₂))| / |b₁ × b₂|.',
                    ],
                    formulas: [
                      'a × (b × c) = (a · c)b - (a · b)c',
                      'd = |(a₂ - a₁) · (b₁ × b₂)| / |b₁ × b₂|',
                    ],
                    updatedAt: hrsAgo(2),
                  },
                ],
                dpps: [
                  {
                    id: 'dpp-vec-1',
                    title: 'DPP 01: Triple Products & Skew Lines',
                    difficulty: 'Foundation',
                    updatedAt: hrsAgo(2),
                    questions: [
                      {
                        id: 'q-vec-1',
                        prompt: 'If vectors a, b, c are mutually perpendicular unit vectors, what is |[a b c]|?',
                        options: ['0', '1', '3', '√3'],
                        correctIndex: 1,
                        explanation:
                          'They form a unit cube of orthogonal edges, so the volume |[a b c]| = 1.',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'batch-systems-eng',
        title: 'Distributed Systems & Cloud Architecture',
        subtitle: 'University-grade systems engineering lectures covering MapReduce, Raft consensus, and storage engines.',
        exam: 'Engineering',
        level: 'Undergrad / Systems',
        language: 'English',
        coverImage: '/src/assets/images/course_systems_cloud_1795792269067.jpg',
        enrolled: false,
        accentColor: '#06b6d4',
        createdAt: hrsAgo(36),
        updatedAt: hrsAgo(1),
        announcements: [
          {
            id: 'ann-sys-1',
            title: 'Raft State Machine Lab Notes',
            body: 'Review leader election & log replication invariants before the Systems Architecture quiz.',
            createdAt: hrsAgo(4),
          },
        ],
        subjects: [
          {
            id: 'subj-sys-dist',
            name: 'Distributed Systems',
            faculty: 'Prof. R. Morris',
            chapters: [
              {
                id: 'ch-sys-raft',
                index: 1,
                title: 'Ch 01: Consensus, Raft & Replicated Logs',
                lectures: [
                  {
                    id: 'lec-sys-1',
                    index: 1,
                    title: 'Lec 01: MapReduce, GFS & Fault-Tolerant Workers',
                    instructor: 'Prof. R. Morris',
                    durationSec: 4680,
                    streamUrl: 'https://ocw.mit.edu/courses/6-824/lecture-01-mapreduce.mp4',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: false,
                    keyTopics: [
                      'Deterministic map/reduce workers and straggler mitigation',
                      'GFS master metadata & chunkserver lease invariants',
                    ],
                    updatedAt: hrsAgo(1),
                  },
                  {
                    id: 'lec-sys-2',
                    index: 2,
                    title: 'Lec 02: Raft Leader Election & Log Safety',
                    instructor: 'Prof. R. Morris',
                    durationSec: 4860,
                    streamUrl: 'https://ocw.mit.edu/courses/6-824/lecture-06-raft.mp4',
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: true,
                    scheduledLabel: 'Today · 21:00',
                    keyTopics: [
                      'Randomized election timeouts & split-vote avoidance',
                      'Log matching property & commit index rules',
                    ],
                    updatedAt: hrsAgo(1),
                  },
                ],
                notes: [
                  {
                    id: 'note-sys-1',
                    title: 'Raft Consensus Safety Invariants',
                    type: 'Lecture Notes',
                    pages: 11,
                    url: 'https://cdn.vidcloud-study.local/notes/raft-invariants.pdf',
                    summaryPoints: [
                      'At most one leader can be elected in a given term because each server casts at most one vote per term.',
                      'A leader never overwrites or deletes entries in its own log; it only appends new entries.',
                    ],
                    formulas: ['Quorum Intersection: |Q₁| + |Q₂| > N ⇒ Q₁ ∩ Q₂ ≠ ∅'],
                    updatedAt: hrsAgo(1),
                  },
                ],
                dpps: [
                  {
                    id: 'dpp-sys-1',
                    title: 'DPP 01: Quorum & Raft Terms',
                    difficulty: 'Advanced',
                    updatedAt: hrsAgo(1),
                    questions: [
                      {
                        id: 'q-sys-1',
                        prompt:
                          'In a 5-node Raft cluster, what is the maximum number of simultaneous node failures the cluster can tolerate while still electing a leader?',
                        options: ['1 node', '2 nodes', '3 nodes', '4 nodes'],
                        correctIndex: 1,
                        explanation:
                          'A 5-node cluster requires a majority quorum of ⌊5/2⌋ + 1 = 3 nodes, so it can tolerate up to 2 failed nodes.',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    dailyActivity: generate30DayStudyMetrics(),
    settings: {
      theme: 'dark',
      sidebarCollapsed: false,
      defaultQuality: '1080p',
      defaultSpeed: 1,
      stripTrackingParams: true,
      autoDetectDuplicates: true,
    },
  };
}
