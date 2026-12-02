import { SubjectInfo, SubjectId } from '../types';

export const SUBJECTS_DATA: Record<SubjectId, SubjectInfo> = {
  mathematics: {
    id: 'mathematics',
    name: 'Matematika',
    uzName: 'Matematika',
    color: '#2563EB',
    bgColor: '#FDF6F0',
    borderColor: '#E8C5C8',
    icon: 'Calculator',
    description: 'Yuqori darajali algebra, planimetriya va stereometriya, matematik analiz hamda statistikani qamrab olgan Milliy Sertifikat matematika imtihoni dasturi.',
    totalQuestions: 120,
    topics: [
      {
        id: 'math_algebra',
        subjectId: 'mathematics',
        name: 'Algebra',
        subtopics: ['Equations & Inequalities', 'Logarithms & Exponents', 'Sequences & Series', 'Polynomials', 'Complex Numbers'],
        description: 'Chiziqli, kvadrat, ko\'phadli, logarifmik va ko\'rsatkichli tenglama hamda ifodalar.',
        iconName: 'Binary'
      },
      {
        id: 'math_geometry',
        subjectId: 'mathematics',
        name: 'Geometriya',
        subtopics: ['Planimetry (Triangles, Circles)', 'Stereometry (Prisms, Pyramids, Spheres)', 'Vectors in Space', 'Coordinate Geometry'],
        description: '2D va 3D geometrik teoremalar, hajm va yuza hisoblari, koordinatalar geometriyasi hamda vektor algebrasi.',
        iconName: 'Shapes'
      },
      {
        id: 'math_functions',
        subjectId: 'mathematics',
        name: 'Funksiyalar',
        subtopics: ['Domain & Range', 'Inverse Functions', 'Function Graphs', 'Transformations', 'Periodic Functions'],
        description: 'Haqiqiy funksiyalar xossalari, grafik almashtirishlar, simmetriya, uzluksizlik va asimptotalar.',
        iconName: 'TrendingUp'
      },
      {
        id: 'math_trigonometry',
        subjectId: 'mathematics',
        name: 'Trigonometriya',
        subtopics: ['Trigonometric Identities', 'Trigonometric Equations', 'Inverse Trigonometric Functions', 'Sine & Cosine Laws'],
        description: 'Birlik aylana, sinuslar/kosinuslar teoremasi, ikkilangan burchak formulalari va murakkab trigonometrik tenglamalarni yechish.',
        iconName: 'Compass'
      },
      {
        id: 'math_probability',
        subjectId: 'mathematics',
        name: 'Ehtimollik',
        subtopics: ['Combinatorics (Permutations, Combinations)', 'Classical Probability', 'Conditional Probability', 'Bernoulli Trials'],
        description: 'Kombinatorik sanash usullari, bog\'liqmas hodisalar, shartli ehtimollik va kutilgan qiymatlar.',
        iconName: 'PieChart'
      },
      {
        id: 'math_calculus',
        subjectId: 'mathematics',
        name: 'Matematik analiz',
        subtopics: ['Limits & Continuity', 'Derivatives & Applications', 'Definite & Indefinite Integrals', 'Area Under Curves'],
        description: 'Differensial va integral hisob, urinma chiziqlar, ekstremum masalalari va aniq integrallar.',
        iconName: 'Activity'
      },
      {
        id: 'math_statistics',
        subjectId: 'mathematics',
        name: 'Statistika',
        subtopics: ['Mean, Median, Mode', 'Variance & Standard Deviation', 'Data Distributions', 'Box Plots & Histograms'],
        description: 'Tavsiflovchi statistika, dispersiya tahlili, tanlanma baholash va statistik talqin.',
        iconName: 'BarChart3'
      }
    ]
  },
  english: {
    id: 'english',
    name: 'Ingliz tili (CEFR / Ko\'p darajali)',
    uzName: 'Ingliz Tili (Milliy Sertifikat)',
    color: '#2B5B84',
    bgColor: '#F0F5F9',
    borderColor: '#C5D7E8',
    icon: 'BookOpen',
    description: 'Tinglash, bo\'lingan ekranli o\'qish, Grammarly uslubidagi AI yozish baholashi va Gapirishni qamrab olgan O\'zbekiston Milliy Sertifikati (Ko\'p darajali / CEFR B2-C1) imtihon formati.',
    totalQuestions: 150,
    topics: [
      {
        id: 'eng_listening',
        subjectId: 'english',
        name: 'Tinglash (1 - 6 qism)',
        subtopics: ['Short Responses', 'Form Completion', 'Speaker Matching', 'Map Labeling', 'Extract Conversations', 'Lecture Notes'],
        description: 'Audio, xarita belgilash va eslatmalarni to\'ldirish bilan 6 ta rasmiy qismni qamrab oluvchi tinglab tushunish.',
        iconName: 'Headphones'
      },
      {
        id: 'eng_reading',
        subjectId: 'english',
        name: 'O\'qish (1 - 5 qism)',
        subtopics: ['Text Gap-Fill', 'Situation Matching', 'Paragraph Headings', 'True/False/Not Given', 'Open Text Cloze'],
        description: 'Chapda matn, o\'ngda savollar/moslashtirish joylashgan bo\'lingan ekranli o\'qish ko\'rinishi.',
        iconName: 'FileText'
      },
      {
        id: 'eng_writing',
        subjectId: 'english',
        name: 'Yozish (1 & 2 topshiriq)',
        subtopics: ['Task 1.1 Short Email', 'Task 1.2 Formal Letter', 'Task 2 Essay'],
        description: 'Jonli so\'z hisoblagichi, CEFR ball tizimi va AI grammatik fikr-mulohaza bilan Grammarly uslubidagi yozish muhiti.',
        iconName: 'PenTool'
      },
      {
        id: 'eng_speaking',
        subjectId: 'english',
        name: 'Gapirish (1 - 3 qism)',
        subtopics: ['Part 1 Short Q&A', 'Part 2 Cue Card / Picture', 'Part 3 Argument Table'],
        description: 'Tayyorgarlik taymerlari, audio yozib olish simulyatori va baholash maslahatlari bilan gapirish baholashi.',
        iconName: 'Mic'
      }
    ]
  },
  physics: {
    id: 'physics',
    name: 'Fizika',
    uzName: 'Fizika',
    color: '#2B5B84',
    bgColor: '#F0F5F9',
    borderColor: '#C5D7E8',
    icon: 'Zap',
    description: 'Mexanika, termodinamika, elektromagnitizm, to\'lqin optikasi va atom fizikasini o\'z ichiga olgan Milliy Sertifikat fizika dasturi.',
    totalQuestions: 110,
    topics: [
      {
        id: 'phys_mechanics',
        subjectId: 'physics',
        name: 'Mexanika',
        subtopics: ['Kinematics', 'Newton\'s Laws', 'Work, Power & Energy', 'Momentum & Impulse', 'Rotational Motion', 'Statics & Hydrostatics'],
        description: 'Harakat tahlili, kuchlar, impuls va energiya saqlanishi, suyuqlik statikasi va aylanma mexanika.',
        iconName: 'Move'
      },
      {
        id: 'phys_thermodynamics',
        subjectId: 'physics',
        name: 'Termodinamika',
        subtopics: ['Molecular Kinetic Theory', 'Ideal Gas Laws', 'First Law of Thermodynamics', 'Heat Transfer & Phase Changes', 'Carnot Cycle'],
        description: 'Gaz qonunlari, ichki energiya, termodinamik ish, issiqlik dvigatellari va FIK tahlili.',
        iconName: 'Flame'
      },
      {
        id: 'phys_electricity',
        subjectId: 'physics',
        name: 'Elektr',
        subtopics: ['Electrostatics & Coulomb Law', 'Electric Field & Potential', 'Capacitors', 'DC Circuits & Ohm\'s Law', 'Kirchhoff Laws'],
        description: 'Elektr kuchlari, maydonlar, elektr potensiali, sig\'im, doimiy tok zanjirlari va elektr quvvati.',
        iconName: 'Zap'
      },
      {
        id: 'phys_magnetism',
        subjectId: 'physics',
        name: 'Magnetizm',
        subtopics: ['Magnetic Field & Lorentz Force', 'Ampere\'s Law', 'Electromagnetic Induction', 'Faraday\'s Law', 'AC Circuits'],
        description: 'Toklar va harakatlanuvchi zaryadlarga ta\'sir etuvchi magnit kuchlari, Faradey induksiyasi, induktivlik va o\'zgaruvchan tok.',
        iconName: 'Magnet'
      },
      {
        id: 'phys_optics',
        subjectId: 'physics',
        name: 'Optika',
        subtopics: ['Geometric Optics (Reflection & Refraction)', 'Lenses & Mirrors', 'Wave Optics (Interference & Diffraction)', 'Polarization'],
        description: 'Snell qonuni, oyna va linza formulalari, optik asboblar, interferensiya naqshlari va yorug\'likning to\'lqin xossalari.',
        iconName: 'Eye'
      },
      {
        id: 'phys_atomic',
        subjectId: 'physics',
        name: 'Atom fizikasi',
        subtopics: ['Photoelectric Effect', 'Bohr Atom Model', 'Nuclear Reactions', 'Radioactivity & Half-life', 'Mass Defect & Binding Energy'],
        description: 'Yorug\'likning kvant tabiati, foton energiyasi, atom energiya sathlari, yadro parchalanishi va massa-energiya ekvivalentligi.',
        iconName: 'Atom'
      }
    ]
  },
  chemistry: {
    id: 'chemistry',
    name: 'Kimyo',
    uzName: 'Kimyo',
    color: '#2D7A5D',
    bgColor: '#F0F7F4',
    borderColor: '#C2E2D6',
    icon: 'FlaskConical',
    description: 'Organik tuzilma, anorganik reaksiya mexanizmlari, fizikaviy kimyo, stexiometriya va davriy xossalarni qamrab olgan Milliy Sertifikat kimyo dasturi.',
    totalQuestions: 105,
    topics: [
      {
        id: 'chem_organic',
        subjectId: 'chemistry',
        name: 'Organik kimyo',
        subtopics: ['Alkanes, Alkenes & Alkynes', 'Aromatic Hydrocarbons', 'Alcohols & Phenols', 'Aldehydes, Ketones & Acids', 'Polymers & Biomolecules'],
        description: 'Organik birikmalar tuzilishi, IUPAC nomenklaturasi, reaksiya mexanizmlari va sintezlari.',
        iconName: 'Dna'
      },
      {
        id: 'chem_inorganic',
        subjectId: 'chemistry',
        name: 'Anorganik kimyo',
        subtopics: ['Non-metals (Halogens, Oxygen, Nitrogen)', 'Metals & Metallurgy', 'Coordination Compounds', 'Oxides, Acids, Bases & Salts'],
        description: 's, p, d blok elementlari xossalari, kislota-asos xatti-harakati, koordinatsion kimyo va anorganik sintezlar.',
        iconName: 'Layers'
      },
      {
        id: 'chem_physical',
        subjectId: 'chemistry',
        name: 'Fizikaviy kimyo',
        subtopics: ['Chemical Thermodynamics', 'Chemical Kinetics', 'Chemical Equilibrium & Le Chatelier', 'Solutions & Concentration', 'Electrochemistry'],
        description: 'Reaksiya tezliklari, katalizatorlar, muvozanat konstantalari, eruvchanlik ko\'paytmasi, entalpiya va galvanik elementlar.',
        iconName: 'Scale'
      },
      {
        id: 'chem_reactions',
        subjectId: 'chemistry',
        name: 'Kimyoviy reaksiyalar',
        subtopics: ['Oxidation-Reduction (Redox)', 'Ionic Equations', 'Electrolysis', 'Acid-Base Titration', 'Stoichiometric Calculations'],
        description: 'Murakkab oksidlanish-qaytarilish reaksiyalarini muvozanatlash, ion almashinuvi, stexiometriya, mol hisoblari va unum foizi.',
        iconName: 'Sparkles'
      },
      {
        id: 'chem_periodic',
        subjectId: 'chemistry',
        name: 'Davriy jadval',
        subtopics: ['Atomic Structure & Electron Configuration', 'Periodic Trends (Electronegativity, Radius)', 'Chemical Bonding (Covalent, Ionic, Metallic)'],
        description: 'Kvant sonlari, orbitallarni to\'ldirish qoidalari, elektromanfiylik tendensiyalari, ionlanish energiyasi va molekulyar geometriya.',
        iconName: 'Grid'
      }
    ]
  },
  biology: {
    id: 'biology',
    name: 'Biologiya',
    uzName: 'Biologiya',
    color: '#B06B22',
    bgColor: '#FAF4EB',
    borderColor: '#ECCAA4',
    icon: 'Microscope',
    description: 'Genetika, inson anatomiyasi, ekologiya, botanika, zoologiya, hujayra biologiyasi va biokimyoni qamrab olgan Milliy Sertifikat biologiya dasturi.',
    totalQuestions: 100,
    topics: [
      {
        id: 'bio_genetics',
        subjectId: 'biology',
        name: 'Genetika',
        subtopics: ['Mendel\'s Laws', 'Sex-Linked Inheritance', 'DNA Replication & Protein Synthesis', 'Mutations & Chromosomal Aberrations', 'Genetic Engineering'],
        description: 'Monogibrid/digibrid chatishtirishlar, nasl daraxti tahlili, genetik kod, transkripsiya/translyatsiya va biotexnologiya.',
        iconName: 'Dna'
      },
      {
        id: 'bio_human_body',
        subjectId: 'biology',
        name: 'Inson tanasi',
        subtopics: ['Circulatory & Respiratory Systems', 'Nervous & Endocrine Systems', 'Digestive System & Metabolism', 'Immune System', 'Musculoskeletal System'],
        description: 'Inson a\'zolar tizimi, fiziologik gomeostaz, nerv signalizatsiyasi, gormonlar va immunologiya.',
        iconName: 'Heart'
      },
      {
        id: 'bio_ecology',
        subjectId: 'biology',
        name: 'Ekologiya',
        subtopics: ['Ecosystems & Food Webs', 'Biogeochemical Cycles', 'Population Dynamics', 'Environmental Protection & Biodiversity'],
        description: 'Trofik darajalar, energiya oqimi, azot/uglerod aylanishi, ekologik suksessiya va tabiatni muhofaza qilish biologiyasi.',
        iconName: 'Trees'
      },
      {
        id: 'bio_botany',
        subjectId: 'biology',
        name: 'Botanika',
        subtopics: ['Plant Anatomy & Tissues', 'Photosynthesis & Respiration', 'Plant Reproduction & Seed Plants', 'Plant Hormones'],
        description: 'Ildiz, poya, barg tuzilishi, o\'tkazuvchi to\'qimalar, Kalvin sikli va gulli o\'simliklar hayot sikli.',
        iconName: 'Flower2'
      },
      {
        id: 'bio_zoology',
        subjectId: 'biology',
        name: 'Zoologiya',
        subtopics: ['Invertebrates (Protozoa, Worms, Arthropods)', 'Vertebrates (Fish, Amphibians, Reptiles, Birds, Mammals)', 'Comparative Anatomy'],
        description: 'Hayvonot dunyosi taksonomiyasi, evolyutsion moslashuvlar va turkumlar bo\'yicha a\'zolar tizimini solishtirish.',
        iconName: 'Bug'
      },
      {
        id: 'bio_cell_biology',
        subjectId: 'biology',
        name: 'Hujayra biologiyasi',
        subtopics: ['Prokaryotic vs Eukaryotic Cells', 'Cell Organelles & Plasma Membrane', 'Mitosis & Meiosis', 'Cellular Respiration & ATP'],
        description: 'Organoidlar ultratuzilishi, membrana orqali tashilish, hujayra sikli tartibga solinishi, xromosoma bo\'linishi va metabolik yo\'llar.',
        iconName: 'Microscope'
      }
    ]
  },
  uzbek: {
    id: 'uzbek',
    name: 'O\'zbek tili va adabiyoti',
    uzName: 'O\'zbek Tili va Adabiyoti',
    color: '#8A3B66',
    bgColor: '#FDF4F8',
    borderColor: '#E8C5D7',
    icon: 'BookMarked',
    description: 'Grammatika, morfologiya, sintaksis hamda mumtoz o\'zbek adabiyoti tahlilini qamrab olgan Milliy Sertifikat ona tili va adabiyot imtihoni dasturi.',
    totalQuestions: 95,
    topics: [
      {
        id: 'uzb_phonetics',
        subjectId: 'uzbek',
        name: 'Fonetika va Imlo',
        subtopics: ['Unli va Undosh Tovushlar', 'Tovush O\'zgarishlari', 'Imlo Qoidalari', 'Bo\'g\'in va Urg\'u'],
        description: 'Fonetika, urg\'u va imlo qoidalari, tovush tushishi va almashinuvi.',
        iconName: 'BookOpen'
      },
      {
        id: 'uzb_morphology',
        subjectId: 'uzbek',
        name: 'Morfologiya',
        subtopics: ['Ot, Sifat, Son', 'Olmosh va Fe\'l', 'R ravish va Ko\'makchi', 'Yuklama va Bog\'lovchi'],
        description: 'Mustaqil va yordamchi so\'z turkumlari, kelshiklar va shaxs-son qo\'shimchalari.',
        iconName: 'Layers'
      },
      {
        id: 'uzb_syntax',
        subjectId: 'uzbek',
        name: 'Sintaksis',
        subtopics: ['So\'z Birikmasi', 'Sodda Cümle', 'Qo\'shma Cümle', 'O\'zlashtirma Gap'],
        description: 'Gap bo\'laklari, ergashgan qo\'shma gaplar va tinish belgilari ishlatilishi.',
        iconName: 'Sparkles'
      },
      {
        id: 'uzb_literature',
        subjectId: 'uzbek',
        name: 'Adabiyot',
        subtopics: ['Alisher Navoiy Asarlari', 'Jadid Adabiyoti', 'Zamonaviy O\'zbek Nasri va She\'riyati'],
        description: 'Mumltoz va zamonaviy adabiyot, g\'azallar tahlili va adabiy tur hamda janrlar.',
        iconName: 'Bookmark'
      }
    ]
  },
  history: {
    id: 'history',
    name: 'O\'zbekiston va jahon tarixi',
    uzName: 'O\'zbekiston va Dunyo Tarixi',
    color: '#7A5B32',
    bgColor: '#FAF6F0',
    borderColor: '#E6D7C2',
    icon: 'Landmark',
    description: 'O\'zbekiston tarixi, Amir Temur davri, Buyuk ipak yo\'li sivilizatsiyasi va jahon tarixining muhim bosqichlarini qamrab olgan Milliy Sertifikat tarix dasturi.',
    totalQuestions: 90,
    topics: [
      {
        id: 'hist_ancient',
        subjectId: 'history',
        name: 'Qadimgi Davr',
        subtopics: ['Ibtidoiy Jamoa Davri', 'Qadimgi Baqtriya va So\'g\'diyona', 'Iskandar Zulqarnayn Yurishlari'],
        description: 'O\'rta Osiyodagi eng qadimgi shahar-davlatlar va ilk sivilizatsiyalar.',
        iconName: 'Landmark'
      },
      {
        id: 'hist_temurids',
        subjectId: 'history',
        name: 'Temuriylar Davri',
        subtopics: ['Amir Temur Saltanati', 'Ulug\'bek va Ilm-fan', 'Temuriylar Renessansi'],
        description: 'Amir Temur va Temuriylar davlati, madaniyati, arxitekturasi hamda geografik qamrovi.',
        iconName: 'Award'
      },
      {
        id: 'hist_khanates',
        subjectId: 'history',
        name: 'Xonliklar Davri',
        subtopics: ['Buxoro Amirligi', 'Xiva Xonligi', 'Qo\'qon Xonligi'],
        description: 'Siyosiy tuzum, iqtisodiyot, tashqi aloqalar va Rossiya imperiyasi bosqini.',
        iconName: 'Shield'
      },
      {
        id: 'hist_modern',
        subjectId: 'history',
        name: 'Zamonaviy Tarix',
        subtopics: ['Jadidchilik Harakati', 'XX Asr O\'zbekiston Tarixi', 'Mustaqillik Davri'],
        description: 'Jadid ma\'rifatparvarlari, 1991-yil Mustaqillik va zamonaviy O\'zbekiston taraqqiyoti.',
        iconName: 'Compass'
      }
    ]
  },
  geography: {
    id: 'geography',
    name: 'Geografiya',
    uzName: 'Geografiya',
    color: '#1F7A6C',
    bgColor: '#EEF7F4',
    borderColor: '#BFE3D6',
    icon: 'Globe',
    description: 'Fizik geografiya, materiklar, siyosiy geografiya va O\'zbekiston geografiyasini qamrab olgan Milliy Sertifikat geografiya dasturi.',
    totalQuestions: 0,
    topics: []
  },
  computer_science: {
    id: 'computer_science',
    name: 'Informatika',
    uzName: 'Informatika',
    color: '#4A3F8C',
    bgColor: '#F1EFFA',
    borderColor: '#D2CCF0',
    icon: 'Cpu',
    description: 'Dasturlash, tarmoqlar, operatsion tizimlar va raqamli texnologiyalarni qamrab olgan Milliy Sertifikat informatika dasturi.',
    totalQuestions: 0,
    topics: []
  },
  russian: {
    id: 'russian',
    name: 'Rus tili',
    uzName: 'Rus Tili',
    color: '#A23B3B',
    bgColor: '#FBF0EF',
    borderColor: '#EBC7C4',
    icon: 'BookMarked',
    description: 'Grammatika, lug\'at boyligi va o\'qib tushunishni qamrab olgan Milliy Sertifikat rus tili dasturi.',
    totalQuestions: 0,
    topics: []
  },
  uzbekistan_history: {
    id: 'uzbekistan_history',
    name: 'O\'zbekiston tarixi',
    uzName: 'O\'zbekiston Tarixi',
    color: '#8A5A2E',
    bgColor: '#FBF3EA',
    borderColor: '#EBD3B0',
    icon: 'Landmark',
    description: 'Umumjahon tarixidan farqli o\'laroq, O\'zbekistonga xos tarixiy davrlarni chuqur qamrab oluvchi Milliy Sertifikat O\'zbekiston tarixi dasturi.',
    totalQuestions: 0,
    topics: []
  }
};
