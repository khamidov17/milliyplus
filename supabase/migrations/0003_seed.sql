-- ============================================================================
-- 0003_seed.sql
-- Full 1:1 port of the hardcoded frontend content (src/data/*.ts) into the
-- Postgres schema from 0001_init.sql, so the app launches with identical
-- content to the current pure-frontend prototype.
--
-- Source files ported in full (every row, not a sample):
--   src/data/subjects.ts     -> topics (subjects themselves are the
--                                 subject_id enum, not a table -- see
--                                 0001_init.sql)
--   src/data/mockExams.ts    -> mock_exam_definitions
--                                 (INITIAL_PAST_MOCK_RESULTS is per-user demo
--                                 activity tied to a fake user, not content
--                                 catalog -- intentionally NOT seeded here)
--   src/data/achievements.ts -> achievement_definitions
--                                 (per-user progress/unlock state -- currentValue,
--                                 isUnlocked, unlockedAt -- belongs in
--                                 user_achievements, created per-user at
--                                 signup/first-action time, NOT bootstrap data,
--                                 so it is intentionally NOT seeded here)
--
-- All primary keys here are text columns in 0001_init.sql (topics.id,
-- questions.id, mock_exam_definitions.id, achievement_definitions.id), so
-- the original human-readable string ids (e.g. 'math_algebra', 'math_q2',
-- 'mock_eng_full', 'ach_first_practice') are preserved verbatim -- no uuid
-- generation needed.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- TOPICS (from subjects.ts SUBJECTS_DATA[*].topics)
-- ----------------------------------------------------------------------------
insert into topics (id, subject_id, name, description, subtopics, icon_name) values
('math_algebra', 'mathematics', 'Algebra', 'Linear, quadratic, polynomial, logarithmic, and exponential equations and expressions.', '{"Equations & Inequalities","Logarithms & Exponents","Sequences & Series","Polynomials","Complex Numbers"}', 'Binary'),
('math_geometry', 'mathematics', 'Geometry', '2D and 3D geometric theorems, volume & surface calculations, coordinate geometry, and vector algebra.', '{"Planimetry (Triangles, Circles)","Stereometry (Prisms, Pyramids, Spheres)","Vectors in Space","Coordinate Geometry"}', 'Shapes'),
('math_functions', 'mathematics', 'Functions', 'Properties of real functions, graph transformations, symmetry, continuity, and asymptotes.', '{"Domain & Range","Inverse Functions","Function Graphs","Transformations","Periodic Functions"}', 'TrendingUp'),
('math_trigonometry', 'mathematics', 'Trigonometry', 'Unit circle, sine/cosine laws, double angle formulas, and solving complex trigonometric equations.', '{"Trigonometric Identities","Trigonometric Equations","Inverse Trigonometric Functions","Sine & Cosine Laws"}', 'Compass'),
('math_probability', 'mathematics', 'Probability', 'Combinatorial counting techniques, independent events, conditional probability, and expected values.', '{"Combinatorics (Permutations, Combinations)","Classical Probability","Conditional Probability","Bernoulli Trials"}', 'PieChart'),
('math_calculus', 'mathematics', 'Calculus', 'Differential and integral calculus, tangent lines, extrema problems, and definite integrals.', '{"Limits & Continuity","Derivatives & Applications","Definite & Indefinite Integrals","Area Under Curves"}', 'Activity'),
('math_statistics', 'mathematics', 'Statistics', 'Descriptive statistics, variance analysis, sample evaluation, and statistical interpretation.', '{"Mean, Median, Mode","Variance & Standard Deviation","Data Distributions","Box Plots & Histograms"}', 'BarChart3'),
('eng_listening', 'english', 'Listening (Part 1 - 6)', 'Listening comprehension covering 6 official parts with audio, map labeling, and note completion.', '{"Short Responses","Form Completion","Speaker Matching","Map Labeling","Extract Conversations","Lecture Notes"}', 'Headphones'),
('eng_reading', 'english', 'Reading (Part 1 - 5)', 'Split-screen reading view with passages on left and questions/matching on right.', '{"Text Gap-Fill","Situation Matching","Paragraph Headings","True/False/Not Given","Open Text Cloze"}', 'FileText'),
('eng_writing', 'english', 'Writing (Task 1 & 2)', 'Grammarly-style writing environment with live word counter, CEFR band scoring, and AI grammar feedback.', '{"Task 1.1 Short Email","Task 1.2 Formal Letter","Task 2 Essay"}', 'PenTool'),
('eng_speaking', 'english', 'Speaking (Part 1 - 3)', 'Speaking assessment with preparation timers, audio recording simulator, and evaluation tips.', '{"Part 1 Short Q&A","Part 2 Cue Card / Picture","Part 3 Argument Table"}', 'Mic'),
('phys_mechanics', 'physics', 'Mechanics', 'Motion analysis, forces, conservation of momentum and energy, fluid statics, and rotational mechanics.', '{"Kinematics","Newton''s Laws","Work, Power & Energy","Momentum & Impulse","Rotational Motion","Statics & Hydrostatics"}', 'Move'),
('phys_thermodynamics', 'physics', 'Thermodynamics', 'Gas laws, internal energy, thermodynamic work, heat engines, and efficiency analysis.', '{"Molecular Kinetic Theory","Ideal Gas Laws","First Law of Thermodynamics","Heat Transfer & Phase Changes","Carnot Cycle"}', 'Flame'),
('phys_electricity', 'physics', 'Electricity', 'Electric forces, fields, electric potential, capacitance, direct current circuits, and electrical power.', '{"Electrostatics & Coulomb Law","Electric Field & Potential","Capacitors","DC Circuits & Ohm''s Law","Kirchhoff Laws"}', 'Zap'),
('phys_magnetism', 'physics', 'Magnetism', 'Magnetic forces on currents and moving charges, Faraday induction, inductance, and alternating currents.', '{"Magnetic Field & Lorentz Force","Ampere''s Law","Electromagnetic Induction","Faraday''s Law","AC Circuits"}', 'Magnet'),
('phys_optics', 'physics', 'Optics', 'Snell''s law, mirror & lens formulas, optical instruments, interference patterns, and wave properties of light.', '{"Geometric Optics (Reflection & Refraction)","Lenses & Mirrors","Wave Optics (Interference & Diffraction)","Polarization"}', 'Eye'),
('phys_atomic', 'physics', 'Atomic Physics', 'Quantum nature of light, photon energy, atomic energy levels, nuclear decay, and mass-energy equivalence.', '{"Photoelectric Effect","Bohr Atom Model","Nuclear Reactions","Radioactivity & Half-life","Mass Defect & Binding Energy"}', 'Atom'),
('chem_organic', 'chemistry', 'Organic', 'Structures, IUPAC nomenclature, reaction mechanisms, and syntheses of organic compounds.', '{"Alkanes, Alkenes & Alkynes","Aromatic Hydrocarbons","Alcohols & Phenols","Aldehydes, Ketones & Acids","Polymers & Biomolecules"}', 'Dna'),
('chem_inorganic', 'chemistry', 'Inorganic', 'Properties of s, p, d block elements, acid-base behavior, coordination chemistry, and inorganic syntheses.', '{"Non-metals (Halogens, Oxygen, Nitrogen)","Metals & Metallurgy","Coordination Compounds","Oxides, Acids, Bases & Salts"}', 'Layers'),
('chem_physical', 'chemistry', 'Physical', 'Reaction rates, catalysts, equilibrium constants, solubility product, enthalpy, and galvanic cells.', '{"Chemical Thermodynamics","Chemical Kinetics","Chemical Equilibrium & Le Chatelier","Solutions & Concentration","Electrochemistry"}', 'Scale'),
('chem_reactions', 'chemistry', 'Chemical Reactions', 'Balancing complex redox reactions, ion exchange, stoichiometry, mole calculations, and yield percentages.', '{"Oxidation-Reduction (Redox)","Ionic Equations","Electrolysis","Acid-Base Titration","Stoichiometric Calculations"}', 'Sparkles'),
('chem_periodic', 'chemistry', 'Periodic Table', 'Quantum numbers, orbital filling rules, electronegativity trends, ionization energy, and molecular geometry.', '{"Atomic Structure & Electron Configuration","Periodic Trends (Electronegativity, Radius)","Chemical Bonding (Covalent, Ionic, Metallic)"}', 'Grid'),
('bio_genetics', 'biology', 'Genetics', 'Monohybrid/dihybrid crosses, pedigree analysis, genetic code, transcription/translation, and biotechnology.', '{"Mendel''s Laws","Sex-Linked Inheritance","DNA Replication & Protein Synthesis","Mutations & Chromosomal Aberrations","Genetic Engineering"}', 'Dna'),
('bio_human_body', 'biology', 'Human Body', 'Human organ systems, physiological homeostasis, neural signaling, hormones, and immunology.', '{"Circulatory & Respiratory Systems","Nervous & Endocrine Systems","Digestive System & Metabolism","Immune System","Musculoskeletal System"}', 'Heart'),
('bio_ecology', 'biology', 'Ecology', 'Trophic levels, energy flow, nitrogen/carbon cycles, ecological succession, and conservation biology.', '{"Ecosystems & Food Webs","Biogeochemical Cycles","Population Dynamics","Environmental Protection & Biodiversity"}', 'Trees'),
('bio_botany', 'biology', 'Botany', 'Structure of roots, stems, leaves, vascular transport, Calvin cycle, and lifecycle of angiosperms.', '{"Plant Anatomy & Tissues","Photosynthesis & Respiration","Plant Reproduction & Seed Plants","Plant Hormones"}', 'Flower2'),
('bio_zoology', 'biology', 'Zoology', 'Taxonomy of animal kingdom, evolutionary adaptations, organ systems comparison across phyla.', '{"Invertebrates (Protozoa, Worms, Arthropods)","Vertebrates (Fish, Amphibians, Reptiles, Birds, Mammals)","Comparative Anatomy"}', 'Bug'),
('bio_cell_biology', 'biology', 'Cell Biology', 'Ultrastructure of organelles, membrane transport, cell cycle regulation, chromosome division, and metabolic pathways.', '{"Prokaryotic vs Eukaryotic Cells","Cell Organelles & Plasma Membrane","Mitosis & Meiosis","Cellular Respiration & ATP"}', 'Microscope'),
('uzb_phonetics', 'uzbek', 'Fonetika va Imlo', 'Fonetika, urg''u va imlo qoidalari, tovush tushishi va almashinuvi.', '{"Unli va Undosh Tovushlar","Tovush O''zgarishlari","Imlo Qoidalari","Bo''g''in va Urg''u"}', 'BookOpen'),
('uzb_morphology', 'uzbek', 'Morfologiya', 'Mustaqil va yordamchi so''z turkumlari, kelshiklar va shaxs-son qo''shimchalari.', '{"Ot, Sifat, Son","Olmosh va Fe''l","R ravish va Ko''makchi","Yuklama va Bog''lovchi"}', 'Layers'),
('uzb_syntax', 'uzbek', 'Sintaksis', 'Gap bo''laklari, ergashgan qo''shma gaplar va tinish belgilari ishlatilishi.', '{"So''z Birikmasi","Sodda Cümle","Qo''shma Cümle","O''zlashtirma Gap"}', 'Sparkles'),
('uzb_literature', 'uzbek', 'Adabiyot', 'Mumltoz va zamonaviy adabiyot, g''azallar tahlili va adabiy tur hamda janrlar.', '{"Alisher Navoiy Asarlari","Jadid Adabiyoti","Zamonaviy O''zbek Nasri va She''riyati"}', 'Bookmark'),
('hist_ancient', 'history', 'Qadimgi Davr', 'O''rta Osiyodagi eng qadimgi shahar-davlatlar va ilk sivilizatsiyalar.', '{"Ibtidoiy Jamoa Davri","Qadimgi Baqtriya va So''g''diyona","Iskandar Zulqarnayn Yurishlari"}', 'Landmark'),
('hist_temurids', 'history', 'Temuriylar Davri', 'Amir Temur va Temuriylar davlati, madaniyati, arxitekturasi hamda geografik qamrovi.', '{"Amir Temur Saltanati","Ulug''bek va Ilm-fan","Temuriylar Renessansi"}', 'Award'),
('hist_khanates', 'history', 'Xonliklar Davri', 'Siyosiy tuzum, iqtisodiyot, tashqi aloqalar va Rossiya imperiyasi bosqini.', '{"Buxoro Amirligi","Xiva Xonligi","Qo''qon Xonligi"}', 'Shield'),
('hist_modern', 'history', 'Zamonaviy Tarix', 'Jadid ma''rifatparvarlari, 1991-yil Mustaqillik va zamonaviy O''zbekiston taraqqiyoti.', '{"Jadidchilik Harakati","XX Asr O''zbekiston Tarixi","Mustaqillik Davri"}', 'Compass');

-- QUESTIONS: intentionally not seeded in this repository. A small original
-- sample dataset lives in supabase/seed/sample_data.sql (run it after migrations).

-- ----------------------------------------------------------------------------
-- MOCK_EXAM_DEFINITIONS intentionally left empty: no real mock exams have
-- been authored yet. Mock Tests must only ever show real, deliberately
-- created content (see 0008_drop_seed_mock_exams.sql) -- do not reintroduce
-- placeholder rows here.
-- ----------------------------------------------------------------------------
-- ACHIEVEMENT_DEFINITIONS (from achievements.ts INITIAL_ACHIEVEMENTS)
-- per-user progress fields (currentValue/isUnlocked/unlockedAt) intentionally
-- dropped here -- they belong in user_achievements, created per user.
-- ----------------------------------------------------------------------------
insert into achievement_definitions (id, title, description, icon, category, target_value) values
('ach_first_practice', 'First Step', 'Complete your very first practice question set.', 'Target', 'practice', 1),
('ach_100_solved', 'Century Solver', 'Solve 100 practice questions successfully.', 'CheckCircle2', 'practice', 100),
('ach_500_solved', 'Question Conqueror', 'Solve 500 practice questions across all subjects.', 'Award', 'practice', 500),
('ach_7_streak', 'Weekly Discipline', 'Maintain a continuous 7-day study streak.', 'Flame', 'streak', 7),
('ach_30_streak', 'Unstoppable Momentum', 'Maintain a 30-day study streak without missing a day.', 'Zap', 'streak', 30),
('ach_1000_xp', 'XP Pioneer', 'Earn 1,000 XP points on Milliy Sertifikat.', 'Star', 'xp', 1000),
('ach_top_100', 'Top 100 Scholar', 'Reach the Top 100 on the Global Leaderboard.', 'Trophy', 'mock', 100),
('ach_mock_master', 'Mock Exam Ace', 'Score 80%+ on any Official National Certificate Mock Exam.', 'GraduationCap', 'mock', 80);
