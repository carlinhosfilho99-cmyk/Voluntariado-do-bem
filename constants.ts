import { Category, EventInfo } from './types';

export const INITIAL_EVENT_INFO: EventInfo = {
  title: "Voluntariados do Bem",
  subtitle: "Ação de Rua - Novembro e Dezembro",
  location: "Espaço Cecam Luz - Av. Dom Eugênio Sales, 40 - Boca do Rio",
  date: "22/11 (Sábado)",
  time: "09h às 11h",
  status: "Ativo"
};

export const INITIAL_CATEGORIES: Category[] = [
  {
    id: 'cat_arroz_doce',
    name: 'Arroz Doce',
    items: [
      {
        id: 'item_arroz_branco',
        name: 'Arroz branco',
        unit: 'kg',
        target: 6,
        collected: 6,
        donors: [{ name: 'Estoque VB', quantity: 6 }]
      },
      {
        id: 'item_acucar',
        name: 'Açúcar branco',
        unit: 'kg',
        target: 3,
        collected: 3,
        donors: [{ name: 'Bianca', quantity: 3 }]
      },
      {
        id: 'item_cocos',
        name: 'Cocos secos (grandes)',
        unit: 'unid',
        target: 6,
        collected: 6,
        donors: [{ name: 'Tania irmã de Denise', quantity: 6 }]
      },
      {
        id: 'item_leite_arroz',
        name: 'Leite',
        unit: 'L',
        target: 12,
        collected: 12,
        donors: [{ name: 'Djjali', quantity: 12 }]
      }
    ]
  },
  {
    id: 'cat_stroganoff',
    name: 'Stroganoff',
    items: [
      {
        id: 'item_frango',
        name: 'Peito de frango',
        unit: 'kg',
        target: 15,
        collected: 12,
        donors: [
          { name: 'A. Mororó', quantity: 10 },
          { name: 'Alisson', quantity: 2 }
        ]
      },
      {
        id: 'item_cebola_strog',
        name: 'Cebola',
        unit: 'kg',
        target: 1.5,
        collected: 2,
        donors: [{ name: 'Elmo', quantity: 2 }]
      },
      {
        id: 'item_alho_strog',
        name: 'Alho',
        unit: 'dentes',
        target: 20,
        collected: 20,
        donors: [{ name: 'Alisson', quantity: 20 }]
      },
      {
        id: 'item_molho',
        name: 'Molho de tomate',
        unit: 'kg',
        target: 3,
        collected: 3,
        donors: [{ name: 'Dani', quantity: 3 }]
      },
      {
        id: 'item_creme_leite',
        name: 'Creme de leite',
        unit: 'L',
        target: 4,
        collected: 4,
        donors: [{ name: 'Arilton', quantity: 4 }]
      },
      {
        id: 'item_ketchup',
        name: 'Ketchup',
        unit: 'L',
        target: 1.5,
        collected: 2,
        donors: [{ name: 'Elmo', quantity: 2 }]
      },
      {
        id: 'item_mostarda',
        name: 'Mostarda',
        unit: 'L',
        target: 1,
        collected: 1,
        donors: [{ name: 'Fernando', quantity: 1 }]
      },
      {
        id: 'item_oleo_strog',
        name: 'Óleo para refogar',
        unit: 'L',
        target: 1,
        collected: 1,
        donors: [{ name: 'Rejane', quantity: 1 }]
      },
      {
        id: 'item_trigo',
        name: 'Farinha de trigo',
        unit: 'kg',
        target: 1,
        collected: 1,
        donors: [{ name: 'Rejane', quantity: 1 }]
      },
      {
        id: 'item_leite_strog',
        name: 'Leite',
        unit: 'L',
        target: 5,
        collected: 5,
        donors: [{ name: 'Rejane', quantity: 5 }]
      }
    ]
  },
  {
    id: 'cat_arroz_passas',
    name: 'Arroz com Passas',
    items: [
      {
        id: 'item_arroz_passas_arroz',
        name: 'Arroz',
        unit: 'kg',
        target: 10,
        collected: 10,
        donors: [{ name: 'Estoque VB', quantity: 10 }]
      },
      {
        id: 'item_passas_pretas',
        name: 'Uvas passas (pretas)',
        unit: 'kg',
        target: 1.5,
        collected: 0,
        donors: []
      },
      {
        id: 'item_cebola_passas',
        name: 'Cebola',
        unit: 'kg',
        target: 2.5,
        collected: 3,
        donors: [{ name: 'Grazi', quantity: 3 }]
      },
      {
        id: 'item_alho_passas',
        name: 'Alho',
        unit: 'g',
        target: 300,
        collected: 300,
        donors: [{ name: 'Aiana', quantity: 300 }]
      },
      {
        id: 'item_manteiga',
        name: 'Manteiga',
        unit: 'g',
        target: 500,
        collected: 500,
        donors: [{ name: 'Lucy Carneiro', quantity: 500 }]
      }
    ]
  },
  {
    id: 'cat_farofa',
    name: 'Farofa',
    items: [
      {
        id: 'item_mandioca',
        name: 'Farinha de mandioca (fina)',
        unit: 'kg',
        target: 8,
        collected: 7,
        donors: [
          { name: 'Jusilena', quantity: 4 },
          { name: 'Alisson', quantity: 3 }
        ]
      },
      {
        id: 'item_oleo_farofa',
        name: 'Óleo',
        unit: 'L',
        target: 2,
        collected: 2,
        donors: [{ name: 'Ludmila', quantity: 2 }]
      },
      {
        id: 'item_cebola_farofa',
        name: 'Cebola',
        unit: 'kg',
        target: 2.5,
        collected: 3,
        donors: [{ name: 'Ludmila', quantity: 3 }]
      },
      {
        id: 'item_alho_farofa',
        name: 'Alho',
        unit: 'g',
        target: 300,
        collected: 300,
        donors: [{ name: 'Aiana', quantity: 300 }]
      },
      {
        id: 'item_bacon',
        name: 'Bacon',
        unit: 'kg',
        target: 1.5,
        collected: 2,
        donors: [{ name: 'Djjali', quantity: 2 }]
      },
      {
        id: 'item_calabresa',
        name: 'Calabresa',
        unit: 'kg',
        target: 1.5,
        collected: 2,
        donors: [{ name: 'Djjali', quantity: 2 }]
      },
      {
        id: 'item_cenoura',
        name: 'Cenoura',
        unit: 'kg',
        target: 1.2,
        collected: 1,
        donors: [{ name: 'Grazi', quantity: 1 }]
      },
      {
        id: 'item_milho',
        name: 'Milho',
        unit: 'kg',
        target: 1,
        collected: 1,
        donors: [{ name: 'Arilton', quantity: 1 }]
      },
      {
        id: 'item_passas_farofa',
        name: 'Passas',
        unit: 'kg',
        target: 1,
        collected: 1,
        donors: [{ name: 'Iêda Maria', quantity: 1 }]
      },
      {
        id: 'item_cheiro_verde',
        name: 'Cheiro-verde (maços grandes)',
        unit: 'unid',
        target: 2,
        collected: 2,
        donors: [{ name: 'Aiana', quantity: 2 }]
      }
    ]
  },
  {
    id: 'cat_kit_higiene',
    name: 'Kit Higiene',
    items: [
      {
        id: 'item_papel_hig',
        name: 'Papéis-higiênicos',
        unit: 'unid',
        target: 200,
        collected: 72,
        donors: [
          { name: 'Fabi', quantity: 20 },
          { name: 'Jailena', quantity: 32 },
          { name: 'Elaine', quantity: 20 }
        ]
      },
      {
        id: 'item_pasta',
        name: 'Pastas de dente',
        unit: 'unid',
        target: 154,
        collected: 39,
        donors: [
          { name: 'Fabi', quantity: 27 },
          { name: 'Edi', quantity: 12 }
        ]
      },
      {
        id: 'item_escova',
        name: 'Escovas',
        unit: 'unid',
        target: 200,
        collected: 20,
        donors: [{ name: 'Fabi', quantity: 20 }]
      },
      {
        id: 'item_sabonete',
        name: 'Sabonetes',
        unit: 'unid',
        target: 200,
        collected: 89,
        donors: [
          { name: 'Fabi', quantity: 77 },
          { name: 'Edi', quantity: 12 }
        ]
      },
      {
        id: 'item_absorvente',
        name: 'Absorventes',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Bárbara Nóbrega', quantity: 100 }]
      }
    ]
  },
  {
    id: 'cat_outros',
    name: 'Outros',
    items: [
      {
        id: 'item_paes',
        name: 'Pães',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Camila', quantity: 100 }]
      },
      {
        id: 'item_agua',
        name: 'Garrafinhas de água',
        unit: 'unid',
        target: 86,
        collected: 15,
        donors: [{ name: 'Rivana Ribeiro', quantity: 15 }]
      },
      {
        id: 'item_refri',
        name: 'Refrigerante',
        unit: 'L',
        target: 10,
        collected: 10,
        donors: [{ name: 'Aiana', quantity: 10 }]
      },
      {
        id: 'item_cafe',
        name: 'Café',
        unit: 'L',
        target: 5,
        collected: 5,
        donors: [{ name: 'Denise', quantity: 5 }]
      },
      {
        id: 'item_saco_papel',
        name: 'Sacos de papel (200g)',
        unit: 'unid',
        target: 200,
        collected: 0,
        donors: []
      },
      {
        id: 'item_saquinho_pao',
        name: 'Saquinhos para pão',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Estoque VB', quantity: 100 }]
      },
      {
        id: 'item_marmita',
        name: 'Marmitas de isopor',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Rosângela', quantity: 100 }]
      },
      {
        id: 'item_copo_isopor',
        name: 'Copos de isopor',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Rosângela', quantity: 100 }]
      },
      {
        id: 'item_garfo',
        name: 'Garfos de plástico',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Edi', quantity: 100 }]
      },
      {
        id: 'item_colher',
        name: 'Colheres de plástico',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Edi', quantity: 100 }]
      },
      {
        id: 'item_copo_desc',
        name: 'Copos descartáveis',
        unit: 'unid',
        target: 100,
        collected: 100,
        donors: [{ name: 'Marta', quantity: 100 }]
      }
    ]
  }
];