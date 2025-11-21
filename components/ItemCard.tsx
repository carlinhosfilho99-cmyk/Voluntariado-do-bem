import React from 'react';
import { Item } from '../types';
import { Check, User, Gift, Trash2 } from 'lucide-react';

interface ItemCardProps {
  item: Item;
  onReserve: (item: Item) => void;
  onRemoveDonor: (itemId: string, donorIndex: number) => void;
}

const ItemCard: React.FC<ItemCardProps> = ({ item, onReserve, onRemoveDonor }) => {
  const percentage = (item.collected / item.target) * 100;
  const isComplete = percentage >= 100;
  
  // Determine progress bar color
  let progressColor = 'bg-blue-500';
  if (percentage >= 100) progressColor = 'bg-green-500';
  else if (percentage >= 50) progressColor = 'bg-yellow-500';

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md transition-shadow duration-300 flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-gray-50 bg-gray-50/50 flex justify-between items-start">
        <div>
          <h3 className="font-bold text-gray-800 text-lg leading-tight">{item.name}</h3>
          <div className="text-xs text-gray-500 mt-1 flex items-center gap-2">
             <span className="bg-gray-200 px-2 py-0.5 rounded text-gray-700 font-mono">Meta: {item.target} {item.unit}</span>
          </div>
        </div>
        <div className="text-right">
             <span className={`text-sm font-bold ${isComplete ? 'text-green-600' : 'text-blue-600'}`}>
                {Math.round(percentage)}%
             </span>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col">
        {/* Progress Section */}
        <div className="mb-4">
          <div className="flex justify-between text-sm text-gray-600 mb-1">
             <span>Arrecadado: <span className="font-semibold">{item.collected} {item.unit}</span></span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-3">
            <div 
              className={`h-3 rounded-full ${progressColor} transition-all duration-500`} 
              style={{ width: `${Math.min(percentage, 100)}%` }}
            ></div>
          </div>
        </div>

        {/* Donors List */}
        <div className="flex-1 mb-4">
            <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1">
               <User size={12} /> Doadores
            </h4>
            {item.donors.length === 0 ? (
                <div className="text-sm text-gray-400 italic bg-gray-50 p-2 rounded border border-dashed border-gray-200 text-center">
                   Aguardando doação...
                </div>
            ) : (
                <ul className="space-y-2 max-h-36 overflow-y-auto pr-1 custom-scrollbar">
                    {item.donors.map((donor, idx) => (
                        <li key={idx} className="text-sm text-gray-700 flex justify-between items-center bg-gray-50 px-3 py-2 rounded-lg border border-gray-100 hover:border-gray-200 transition-colors">
                            <span className="truncate max-w-[50%] font-medium" title={donor.name}>{donor.name}</span>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-600 font-mono bg-white px-2 py-0.5 rounded border border-gray-200 shadow-sm">
                                    {donor.quantity}{item.unit}
                                </span>
                                <button 
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      onRemoveDonor(item.id, idx);
                                    }}
                                    className="text-red-500 bg-red-50 hover:bg-red-100 hover:text-red-700 border border-red-100 p-2 rounded-lg transition-all active:scale-95 touch-manipulation relative z-10 cursor-pointer"
                                    title="Remover doação"
                                    aria-label="Excluir doação"
                                >
                                    <Trash2 size={16} className="pointer-events-none" />
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>

        {/* Action Button */}
        <div className="mt-auto pt-3 border-t border-gray-50">
          {isComplete ? (
            <button 
                onClick={() => onReserve(item)}
                className="w-full py-2 bg-green-50 text-green-700 border border-green-200 rounded-lg font-semibold flex items-center justify-center gap-2 cursor-pointer hover:bg-green-100 transition-colors"
            >
                <Check size={18} />
                Completo
            </button>
          ) : (
            <button
              onClick={() => onReserve(item)}
              className="w-full py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-bold shadow-sm transition-all flex items-center justify-center gap-2 active:scale-95"
            >
              <Gift size={18} />
              Reservar
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ItemCard;