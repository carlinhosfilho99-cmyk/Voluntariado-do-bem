import React from 'react';
import { Ban, AlertOctagon } from 'lucide-react';

// Mantivemos o Logo para identificação visual, mas em tons de cinza
const Logo = () => (
  <svg viewBox="0 0 500 500" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
    <circle cx="250" cy="250" r="250" fill="#52525b" /> {/* Cinza escuro */}
    <circle cx="250" cy="250" r="235" fill="none" stroke="white" strokeWidth="4" strokeDasharray="15 10" opacity="0.5" />
    <path d="M 120 340 C 120 340 150 410 250 410 C 350 410 380 340 380 340 L 380 420 L 120 420 Z" fill="white" />
    <g transform="translate(150, 70) scale(1)">
        <path d="M 100 0 C 45 0 0 45 0 100 C 0 140 25 170 50 190 L 50 220 C 50 230 60 240 70 240 L 130 240 C 140 240 150 230 150 220 L 150 190 C 175 170 200 140 200 100 C 200 45 155 0 100 0 Z" 
              fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" />
        <path d="M 100 50 C 75 20 35 35 35 75 C 35 110 100 160 100 160 C 100 160 165 110 165 75 C 165 35 125 20 100 50 Z" fill="#d1d5db" />
        <line x1="70" y1="205" x2="130" y2="205" stroke="white" strokeWidth="6" />
        <line x1="70" y1="220" x2="130" y2="220" stroke="white" strokeWidth="6" />
        <line x1="100" y1="-25" x2="100" y2="-45" stroke="white" strokeWidth="6" strokeLinecap="round" />
        <line x1="-15" y1="30" x2="-30" y2="15" stroke="white" strokeWidth="6" strokeLinecap="round" />
        <line x1="215" y1="30" x2="230" y2="15" stroke="white" strokeWidth="6" strokeLinecap="round" />
    </g>
    <text x="250" y="460" textAnchor="middle" fill="white" fontSize="40" fontWeight="bold" fontFamily="sans-serif" style={{ textShadow: '0px 2px 4px rgba(0,0,0,0.2)' }}>VOLUNTARIADOS</text>
    <text x="250" y="492" textAnchor="middle" fill="white" fontSize="32" fontWeight="bold" fontFamily="sans-serif" style={{ textShadow: '0px 2px 4px rgba(0,0,0,0.2)' }}>DO BEM</text>
  </svg>
);

function App() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-100 text-gray-600 p-6 relative overflow-hidden">
      
      {/* Background Pattern */}
      <div className="absolute inset-0 opacity-5 pointer-events-none">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-gray-400 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-gray-400 rounded-full blur-3xl"></div>
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="flex justify-center mb-8">
           <div className="w-24 h-24 opacity-75 grayscale filter">
              <Logo />
           </div>
        </div>

        <div className="bg-white p-8 rounded-2xl shadow-xl border border-gray-200 text-center">
          <div className="flex justify-center mb-6">
            <div className="p-4 bg-red-50 rounded-full ring-8 ring-red-50/50">
                <Ban size={48} className="text-red-500" />
            </div>
          </div>
          
          <h1 className="text-2xl font-bold text-gray-800 mb-3">
            Link Desativado
          </h1>
          
          <p className="text-gray-500 mb-6 leading-relaxed">
            Este projeto foi encerrado ou pausado pelo administrador. Não é mais possível visualizar a lista de itens ou realizar novas reservas.
          </p>

          <div className="flex items-center justify-center gap-2 text-xs font-medium text-gray-400 bg-gray-50 py-3 rounded-lg border border-gray-100">
             <AlertOctagon size={14} />
             <span>Acesso Suspenso Temporariamente</span>
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 mt-8">
          &copy; 2024 Voluntariados do Bem
        </p>
      </div>
    </div>
  );
}

export default App;