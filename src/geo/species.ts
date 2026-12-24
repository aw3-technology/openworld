/** The shapes a tree can take. Each species names the closest one. */
export type TreeForm = 'broad' | 'dense' | 'column' | 'gum' | 'blossom' | 'date' | 'fan' | 'conifer';
export interface Species {
  match: RegExp;
  form: TreeForm;
  /** Leaves in summer. */
  leaf: string;
  /** Leaves in late autumn, for trees that drop them. */
  autumn?: string;
  /** What it looks like in flower, and the months it does, from 1 to 12. */
  flower?: [color: string, from: number, to: number];
  /** Metres tall when grown. */
  tall: number;
}
/** First match wins, by scientific name. Anything unknown is a plain broad tree. */
export const SPECIES: Species[] = [
  { match: /^Pla?tanus/i, form: 'broad', leaf: '#a9b86a', autumn: '#c08a3e', tall: 12 },
  { match: /^Ginkgo/i, form: 'column', leaf: '#a5bd62', autumn: '#f0c22f', tall: 11 },
  { match: /^Liquidambar/i, form: 'column', leaf: '#93ae5e', autumn: '#c04a2c', tall: 13 },
  { match: /^Populus/i, form: 'column', leaf: '#9db266', autumn: '#d9b13c', tall: 16 },
  { match: /^Acer/i, form: 'broad', leaf: '#93ab58', autumn: '#c8472a', tall: 8 },
  { match: /^(Ulmus|Zelkova|Celtis|Tilia|Fraxinus|Pistacia|Koelreuteria|Liriodendron|Robinia|Quercus rubra)/i, form: 'broad', leaf: '#9ab25c', autumn: '#cda23f', tall: 10 },
  { match: /^Prunus cerasifera/i, form: 'blossom', leaf: '#8a4552', autumn: '#7c3a40', flower: ['#f4cfdc', 2, 3], tall: 5.5 },
  { match: /^Prunus/i, form: 'blossom', leaf: '#93ad5f', autumn: '#cf7f3c', flower: ['#f7b9cf', 3, 4], tall: 6 },
  { match: /^Pyrus/i, form: 'blossom', leaf: '#8ba656', autumn: '#b5442e', flower: ['#fbfaf4', 1, 3], tall: 8 },
  { match: /^Magnolia/i, form: 'dense', leaf: '#6c8a4a', flower: ['#8c9f68', 5, 8], tall: 8 },
  { match: /^(Metrosideros|Callistemon)/i, form: 'dense', leaf: '#7c9360', flower: ['#b4584a', 5, 8], tall: 6 },
  { match: /^(Corymbia ficifolia|Corymbia)/i, form: 'dense', leaf: '#7d9152', flower: ['#d9694a', 7, 10], tall: 8 },
  { match: /^Eucalyptus/i, form: 'gum', leaf: '#93a681', tall: 19 },
  { match: /^(Melaleuca|Acacia|Lophostemon|Tristaniopsis|Casuarina|Geijera|Agonis)/i, form: 'gum', leaf: '#829a58', tall: 10 },
  { match: /^Olea/i, form: 'broad', leaf: '#a2ab8d', tall: 6 },
  { match: /^Jacaranda/i, form: 'broad', leaf: '#99b365', flower: ['#8f7fd0', 5, 7], tall: 9 },
  { match: /^(Washingtonia|Trachycarpus|Chamaerops|Brahea|Livistona)/i, form: 'fan', leaf: '#93a95c', tall: 16 },
  { match: /^(Phoenix|Syagrus|Archontophoenix|Howea|Butia|Palm)/i, form: 'date', leaf: '#86a055', tall: 11 },
  { match: /^(Cupressus|Hesperocyparis|Juniperus|Pinus|Sequoia|Cedrus|Taxus|Araucaria|Thuja|Picea|Calocedrus|Pseudotsuga)/i, form: 'conifer', leaf: '#5f7c4c', tall: 13 },
  { match: /^(Ficus|Pittosporum|Ligustrum|Laurus|Ceratonia|Maytenus|Eriobotrya|Schinus|Afrocarpus|Podocarpus|Quercus|Rhamnus|Lagunaria|Arbutus|Lyonothamnus|Cinnamomum)/i, form: 'dense', leaf: '#6f8f48', tall: 8 },
  { match: /./, form: 'broad', leaf: '#96ae5e', tall: 8 },
];
export const speciesOf = (name: string): number => SPECIES.findIndex((s) => s.match.test(name || 'x'));
