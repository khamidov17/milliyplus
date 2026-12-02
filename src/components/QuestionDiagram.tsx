import React from 'react';

interface QuestionDiagramProps {
  type?: 'geometry_triangle' | 'physics_circuit' | 'chemistry_molecule' | 'biology_cell' | 'math_function' | 'physics_vectors';
}

export const QuestionDiagram: React.FC<QuestionDiagramProps> = ({ type }) => {
  if (!type) return null;

  switch (type) {
    case 'geometry_triangle':
      return (
        <div className="w-full max-w-sm mx-auto my-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 flex flex-col items-center justify-center">
          <svg viewBox="0 0 300 180" className="w-full h-36 stroke-brand-500 dark:stroke-brand-400 fill-none stroke-2">
            {/* Triangle ABC */}
            <polygon points="40,140 260,140 160,30" className="fill-brand-500 dark:fill-brand-400/10 stroke-brand-500 dark:stroke-brand-400" strokeWidth="2.5" />
            {/* Vertices Labels */}
            <text x="30" y="160" className="fill-gray-800 dark:fill-white/90 text-xs font-bold font-sans">A</text>
            <text x="160" y="20" className="fill-gray-800 dark:fill-white/90 text-xs font-bold font-sans">B (60°)</text>
            <text x="265" y="160" className="fill-gray-800 dark:fill-white/90 text-xs font-bold font-sans">C</text>
            {/* Side Length Labels */}
            <text x="85" y="80" className="fill-brand-500 dark:fill-brand-400 text-xs font-medium font-sans">c = 8 cm</text>
            <text x="215" y="80" className="fill-brand-500 dark:fill-brand-400 text-xs font-medium font-sans">a = 10 cm</text>
            <text x="140" y="160" className="fill-brand-500 dark:fill-brand-400 text-xs font-bold font-sans">b = AC = ?</text>
            {/* Angle arc at B */}
            <path d="M 145 50 A 20 20 0 0 0 170 52" className="stroke-gray-400 dark:stroke-gray-500" strokeWidth="2" />
          </svg>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 italic">Rasm: ABC uchburchagi, AB = 8 sm, BC = 10 sm, ∠B = 60°</span>
        </div>
      );

    case 'physics_circuit':
      return (
        <div className="w-full max-w-sm mx-auto my-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-brand-200 dark:border-brand-500/30 flex flex-col items-center justify-center">
          <svg viewBox="0 0 320 160" className="w-full h-36 stroke-brand-700 dark:stroke-brand-400 fill-none stroke-2">
            {/* Wire outer loop */}
            <rect x="40" y="20" width="240" height="120" rx="8" className="stroke-brand-700 dark:stroke-brand-400" strokeWidth="2" />
            {/* DC Battery Symbol */}
            <line x1="40" y1="70" x2="40" y2="90" strokeWidth="4" className="stroke-brand-700 dark:stroke-brand-400" />
            <line x1="30" y1="75" x2="30" y2="85" strokeWidth="2" className="stroke-brand-700 dark:stroke-brand-400" />
            <text x="12" y="84" className="fill-brand-700 dark:fill-brand-400 text-xs font-bold font-sans">12V</text>
            
            {/* Parallel Resistors */}
            <line x1="160" y1="20" x2="160" y2="140" strokeWidth="2" className="stroke-brand-700 dark:stroke-brand-400" />
            {/* R1 */}
            <rect x="100" y="10" width="30" height="20" className="fill-brand-700 dark:fill-brand-400/20 stroke-brand-700 dark:stroke-brand-400" />
            <text x="102" y="24" className="fill-gray-800 dark:fill-white/90 text-[10px] font-bold">R₁=6Ω</text>
            {/* R2 */}
            <rect x="200" y="10" width="30" height="20" className="fill-brand-700 dark:fill-brand-400/20 stroke-brand-700 dark:stroke-brand-400" />
            <text x="201" y="24" className="fill-gray-800 dark:fill-white/90 text-[10px] font-bold">R₂=12Ω</text>

            {/* Current arrows */}
            <polygon points="120,140 125,137 125,143" className="fill-brand-700 dark:fill-brand-400" />
            <text x="115" y="155" className="fill-brand-700 dark:fill-brand-400 text-xs font-bold font-sans">I = ?</text>
          </svg>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 italic">Rasm: 12V manbali parallel DC sxema</span>
        </div>
      );

    case 'chemistry_molecule':
      return (
        <div className="w-full max-w-sm mx-auto my-3 p-3 bg-success-50 dark:bg-success-500/15 rounded-xl border border-success-200 dark:border-success-500/30 flex flex-col items-center justify-center">
          <svg viewBox="0 0 300 120" className="w-full h-28 fill-none">
            {/* Reaction scheme */}
            <text x="20" y="65" className="fill-success-600 dark:fill-success-500 text-sm font-bold font-mono">CaCO₃ (s)</text>
            <path d="M 120 60 L 170 60" className="stroke-success-600 dark:stroke-success-500" strokeWidth="2" />
            <polygon points="170,60 163,56 163,64" className="fill-success-600 dark:fill-success-500" />
            <text x="140" y="50" className="fill-warning-600 dark:fill-warning-500 text-xs font-bold font-sans">Δ (Heat)</text>
            <text x="180" y="65" className="fill-success-600 dark:fill-success-500 text-sm font-bold font-mono">CaO + CO₂ ↑</text>
            <text x="20" y="95" className="fill-gray-500 dark:fill-gray-400 text-xs">m = 20g (M=100)</text>
            <text x="190" y="95" className="fill-brand-500 dark:fill-brand-400 text-xs font-bold">m = ? g (M=44)</text>
          </svg>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 italic">Termik parchalanish reaksiyasi sxemasi</span>
        </div>
      );

    case 'biology_cell':
      return (
        <div className="w-full max-w-sm mx-auto my-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-warning-200 dark:border-warning-500/30 flex flex-col items-center justify-center">
          <svg viewBox="0 0 280 140" className="w-full h-32 fill-none">
            {/* Punnett Square 2x2 */}
            <rect x="70" y="20" width="140" height="100" className="stroke-warning-600 dark:stroke-warning-500" strokeWidth="2" />
            <line x1="140" y1="20" x2="140" y2="120" className="stroke-warning-600 dark:stroke-warning-500" strokeWidth="2" />
            <line x1="70" y1="70" x2="210" y2="70" className="stroke-warning-600 dark:stroke-warning-500" strokeWidth="2" />
            {/* Gametes */}
            <text x="95" y="14" className="fill-warning-600 dark:fill-warning-500 text-xs font-bold">T</text>
            <text x="165" y="14" className="fill-warning-600 dark:fill-warning-500 text-xs font-bold">t</text>
            <text x="50" y="50" className="fill-warning-600 dark:fill-warning-500 text-xs font-bold">T</text>
            <text x="50" y="100" className="fill-warning-600 dark:fill-warning-500 text-xs font-bold">t</text>
            {/* Offspring Box Contents */}
            <text x="95" y="50" className="fill-brand-500 dark:fill-brand-400 text-sm font-bold">TT</text>
            <text x="165" y="50" className="fill-gray-800 dark:fill-white/90 text-sm font-bold">Tt</text>
            <text x="95" y="100" className="fill-gray-800 dark:fill-white/90 text-sm font-bold">Tt</text>
            <text x="165" y="100" className="fill-gray-800 dark:fill-white/90 text-sm font-bold">tt</text>
          </svg>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 italic">Pennet kvadrati: Monogibrid chatishtirish (Tt × Tt)</span>
        </div>
      );

    case 'physics_vectors':
      return (
        <div className="w-full max-w-sm mx-auto my-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-brand-200 dark:border-brand-500/30 flex flex-col items-center justify-center">
          <svg viewBox="0 0 280 100" className="w-full h-24 fill-none">
            <line x1="20" y1="70" x2="260" y2="70" className="stroke-gray-500 dark:stroke-gray-400" strokeWidth="2" />
            {/* Car box */}
            <rect x="40" y="45" width="50" height="25" rx="4" className="fill-brand-700 dark:fill-brand-400 stroke-brand-700 dark:stroke-brand-400" />
            <circle cx="52" cy="70" r="5" className="fill-gray-800 dark:fill-white/90" />
            <circle cx="78" cy="70" r="5" className="fill-gray-800 dark:fill-white/90" />
            {/* Acceleration arrow */}
            <line x1="95" y1="57" x2="160" y2="57" className="stroke-brand-500 dark:stroke-brand-400" strokeWidth="2.5" />
            <polygon points="160,57 152,53 152,61" className="fill-brand-500 dark:fill-brand-400" />
            <text x="110" y="48" className="fill-brand-500 dark:fill-brand-400 text-xs font-bold">a = ?</text>
            {/* Displacement s = 100m */}
            <text x="180" y="57" className="fill-brand-700 dark:fill-brand-400 text-xs font-bold">s = 100m, v = 20m/s</text>
          </svg>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 italic">Bir tekis tezlanuvchan harakat diagrammasi</span>
        </div>
      );

    case 'math_function':
      return (
        <div className="w-full max-w-sm mx-auto my-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 flex flex-col items-center justify-center">
          <svg viewBox="0 0 280 110" className="w-full h-28 fill-none">
            <line x1="20" y1="80" x2="260" y2="80" className="stroke-gray-800 dark:stroke-white/90" strokeWidth="1.5" />
            <line x1="60" y1="10" x2="60" y2="100" className="stroke-gray-800 dark:stroke-white/90" strokeWidth="1.5" />
            {/* Critical points x = 2, 3, 4 */}
            <circle cx="110" cy="80" r="4" className="fill-brand-500 dark:fill-brand-400" />
            <text x="105" y="98" className="fill-gray-800 dark:fill-white/90 text-xs font-bold">x=2</text>
            <circle cx="150" cy="80" r="4" className="fill-brand-500 dark:fill-brand-400" />
            <text x="145" y="98" className="fill-gray-800 dark:fill-white/90 text-xs font-bold">x=3</text>
            {/* Asymptote at x = 4 */}
            <line x1="200" y1="10" x2="200" y2="100" strokeDasharray="4 4" className="stroke-brand-500 dark:stroke-brand-400" strokeWidth="2" />
            <text x="195" y="98" className="fill-brand-500 dark:fill-brand-400 text-xs font-bold">x=4 (hollow)</text>
          </svg>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 italic">Funksiya aniqlanish sohasi oralig'i xaritasi</span>
        </div>
      );

    default:
      return null;
  }
};
