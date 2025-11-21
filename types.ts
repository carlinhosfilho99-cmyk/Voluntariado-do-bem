export interface Donor {
  name: string;
  quantity: number;
}

export interface Item {
  id: string;
  name: string;
  unit: string;
  target: number;
  collected: number;
  donors: Donor[];
}

export interface Category {
  id: string;
  name: string;
  items: Item[];
}

export interface EventInfo {
  title: string;
  subtitle: string;
  location: string;
  date: string;
  time: string;
  status: 'Ativo' | 'Inativo' | 'Concluído';
}

export interface Stats {
  progress: number;
  itemsComplete: number;
  totalItems: number;
  activeDonors: number;
}