import React, { useState, useEffect } from 'react';
import { Item } from '../types';
import { X, CheckCircle } from 'lucide-react';

interface DonationModalProps {
  item: Item | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (itemId: string, donorName: string, quantity: number) => void;
}

const DonationModal: React.FC<DonationModalProps> = ({ item, isOpen, onClose, onConfirm }) => {
  const [donorName, setDonorName] = useState('');
  const [quantity, setQuantity] = useState('');
  
  useEffect(() => {
    if (isOpen) {
      setDonorName('');
      setQuantity('');
    }
  }, [isOpen]);

  if (!isOpen || !item) return null;

  const remaining = Math.max(0, item.target - item.collected);
  const progress = (item.collected / item.target) * 100;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(quantity);
    if (donorName && qty > 0) {
      onConfirm(item.id, donorName, qty);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden transform transition-all scale-100">
        <div className="bg-gradient-to-r from-teal-600 to-teal-700 p-6 text-white flex justify-between items-center">
          <div>
            <h3 className="text-lg font-bold">Reservar Item</h3>
            <p className="text-sm text-teal-100 opacity-90">{item.name}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/20 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>
        
        <div className="p-6">
           <div className="mb-6 bg-blue-50 border border-blue-100 rounded-lg p-4">
             <div className="flex justify-between text-sm text-gray-600 mb-1">
               <span>Meta: <strong>{item.target} {item.unit}</strong></span>
               <span>Faltam: <strong>{remaining > 0 ? remaining : 0} {item.unit}</strong></span>
             </div>
             <div className="w-full bg-gray-200 rounded-full h-2.5 mt-2">
                <div 
                  className={`h-2.5 rounded-full ${progress >= 100 ? 'bg-green-500' : 'bg-blue-500'}`} 
                  style={{ width: `${Math.min(100, progress)}%` }}
                ></div>
             </div>
           </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Seu Nome</label>
              <input
                type="text"
                required
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder="Ex: Maria Silva"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-all outline-none"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Quantidade ({item.unit})
              </label>
              <div className="relative">
                <input
                    type="number"
                    required
                    step="0.1"
                    min="0.1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder={`Sugestão: ${remaining > 0 ? remaining : 'Doação livre'}`}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-all outline-none"
                />
                {remaining > 0 && (
                    <button
                        type="button"
                        onClick={() => setQuantity(remaining.toString())}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-xs bg-gray-100 hover:bg-gray-200 text-gray-600 px-2 py-1 rounded"
                    >
                        Max Sugerido
                    </button>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                * Você pode doar mais do que a meta se desejar.
              </p>
            </div>

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 font-bold shadow-md hover:shadow-lg transition-all flex justify-center items-center gap-2"
              >
                <CheckCircle size={18} />
                Confirmar
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default DonationModal;