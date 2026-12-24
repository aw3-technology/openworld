/** Where the moon and stars are, worked out from the date. Angles in radians unless they say otherwise. */
const RAD = Math.PI / 180;
export type Vec = [east: number, up: number, south: number];
const days = (time: Date) => time.getTime() / 86_400_000 - 10_957.5; // Since noon on 1 January 2000.

/** The sky's turn at a longitude, in radians. */
export function siderealTime(lon: number, time: Date): number {
  return (((280.46061837 + 360.98564736629 * days(time) + lon) % 360) + 360) % 360 * RAD;
}

/** Turns a spot on the star map into a direction in the scene. */
export function direction(ra: number, dec: number, lat: number, sidereal: number): Vec {
  const h = sidereal - ra;
  const f = lat * RAD;
  return [
    -Math.cos(dec) * Math.sin(h),
    Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(h),
    -(Math.cos(f) * Math.sin(dec) - Math.sin(f) * Math.cos(dec) * Math.cos(h)),
  ];
}

/** Right ascension and declination of the moon, good to about a third of a degree. */
export function moonAt(time: Date): { ra: number; dec: number } {
  const d = days(time);
  const l = (218.316 + 13.176396 * d) * RAD;
  const m = (134.963 + 13.064993 * d) * RAD;
  const f = (93.272 + 13.22935 * d) * RAD;
  const e = (297.85 + 12.190749 * d) * RAD;
  const s = (357.529 + 0.98560028 * d) * RAD;
  const lon = l + (6.289 * Math.sin(m) + 1.274 * Math.sin(2 * e - m) + 0.658 * Math.sin(2 * e) - 0.186 * Math.sin(s) + 0.214 * Math.sin(2 * m) - 0.114 * Math.sin(2 * f)) * RAD;
  const lat = (5.128 * Math.sin(f) + 0.281 * Math.sin(m + f) + 0.278 * Math.sin(m - f)) * RAD;
  const tilt = 23.439 * RAD;
  return {
    ra: Math.atan2(Math.sin(lon) * Math.cos(tilt) - Math.tan(lat) * Math.sin(tilt), Math.cos(lon)),
    dec: Math.asin(Math.sin(lat) * Math.cos(tilt) + Math.cos(lat) * Math.sin(tilt) * Math.sin(lon)),
  };
}

/** Turns a direction about the pole, which is how far the moon trails the sun at each phase. */
export function aroundPole([x, y, z]: Vec, angle: number, lat: number): Vec {
  const [ky, kz] = [Math.sin(lat * RAD), -Math.cos(lat * RAD)];
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const along = (y * ky + z * kz) * (1 - c);
  return [x * c + (ky * z - kz * y) * s, y * c + kz * x * s + ky * along, z * c - ky * x * s + kz * along];
}

/** The part of the moon's face that's lit, 0 to 1. */
export const litPart = (sun: Vec, moon: Vec) => (1 - (sun[0] * moon[0] + sun[1] * moon[1] + sun[2] * moon[2])) / 2;

/** Constellations as lines between bright stars. Each star is right ascension in hours, declination in degrees, magnitude. */
type Star = [number, number, number];
const S: Record<string, Star> = {
  Betelgeuse: [5.919, 7.41, 0.5], Rigel: [5.242, -8.2, 0.13], Bellatrix: [5.419, 6.35, 1.64], Saiph: [5.796, -9.67, 2.06], Alnitak: [5.679, -1.94, 1.77], Alnilam: [5.604, -1.2, 1.69], Mintaka: [5.533, -0.3, 2.23], Meissa: [5.585, 9.93, 3.4],
  Dubhe: [11.062, 61.75, 1.79], Merak: [11.031, 56.38, 2.37], Phecda: [11.897, 53.69, 2.44], Megrez: [12.257, 57.03, 3.31], Alioth: [12.9, 55.96, 1.77], Mizar: [13.399, 54.93, 2.27], Alkaid: [13.792, 49.31, 1.86],
  Polaris: [2.53, 89.26, 1.98], Yildun: [17.537, 86.59, 4.35], EpsUMi: [16.766, 82.04, 4.2], ZetUMi: [15.734, 77.79, 4.3], EtaUMi: [16.292, 75.76, 4.95], Kochab: [14.845, 74.16, 2.08], Pherkad: [15.345, 71.83, 3.05],
  Caph: [0.153, 59.15, 2.27], Schedar: [0.675, 56.54, 2.23], Navi: [0.945, 60.72, 2.47], Ruchbah: [1.43, 60.24, 2.68], Segin: [1.907, 63.67, 3.37],
  Deneb: [20.69, 45.28, 1.25], Sadr: [20.371, 40.26, 2.2], Albireo: [19.512, 27.96, 3.1], DelCyg: [19.75, 45.13, 2.87], Aljanah: [20.77, 33.97, 2.46], EtaCyg: [19.938, 35.08, 3.88],
  Vega: [18.616, 38.78, 0.03], Sheliak: [18.835, 33.36, 3.45], Sulafat: [18.982, 32.69, 3.24], Del2Lyr: [18.908, 36.9, 4.3], Zet1Lyr: [18.746, 37.6, 4.36],
  Altair: [19.846, 8.87, 0.77], Tarazed: [19.771, 10.61, 2.72], Alshain: [19.922, 6.41, 3.71], DelAql: [19.425, 3.11, 3.36], ZetAql: [19.09, 13.86, 2.99], TheAql: [20.188, -0.82, 3.24], LamAql: [19.104, -4.88, 3.43],
  Regulus: [10.139, 11.97, 1.35], EtaLeo: [10.122, 16.76, 3.48], Algieba: [10.333, 19.84, 2.01], Adhafera: [10.278, 23.42, 3.43], MuLeo: [9.879, 26.01, 3.88], EpsLeo: [9.764, 23.77, 2.98], Zosma: [11.235, 20.52, 2.56], Chertan: [11.237, 15.43, 3.33], Denebola: [11.818, 14.57, 2.14],
  Castor: [7.577, 31.89, 1.58], Pollux: [7.755, 28.03, 1.14], Alhena: [6.629, 16.4, 1.93], Tejat: [6.383, 22.51, 2.88], Mebsuta: [6.732, 25.13, 3.06], Wasat: [7.335, 21.98, 3.53], Mekbuda: [7.068, 20.57, 4.01],
  Aldebaran: [4.599, 16.51, 0.85], Elnath: [5.438, 28.61, 1.65], ZetTau: [5.627, 21.14, 3.0], GamTau: [4.33, 15.63, 3.65], EpsTau: [4.477, 19.18, 3.53], LamTau: [4.011, 12.49, 3.47], Alcyone: [3.791, 24.11, 2.87],
  Sirius: [6.752, -16.72, -1.46], Mirzam: [6.378, -17.96, 1.98], Wezen: [7.14, -26.39, 1.83], Adhara: [6.977, -28.97, 1.5], Aludra: [7.402, -29.3, 2.45], Procyon: [7.655, 5.22, 0.34], Gomeisa: [7.453, 8.29, 2.89],
  Capella: [5.278, 46.0, 0.08], Menkalinan: [5.992, 44.95, 1.9], TheAur: [5.995, 37.21, 2.62], Hassaleh: [4.95, 33.17, 2.69], EpsAur: [5.033, 43.82, 3.0],
  Alpheratz: [0.14, 29.09, 2.06], Scheat: [23.063, 28.08, 2.42], Markab: [23.079, 15.21, 2.48], Algenib: [0.22, 15.18, 2.83], Enif: [21.736, 9.88, 2.39], Homam: [22.691, 10.83, 3.4], Mirach: [1.162, 35.62, 2.05], Almach: [2.065, 42.33, 2.26], DelAnd: [0.655, 30.86, 3.28],
  Antares: [16.49, -26.43, 1.09], Dschubba: [16.006, -22.62, 2.32], Acrab: [16.091, -19.81, 2.62], PiSco: [15.981, -26.11, 2.89], TauSco: [16.598, -28.22, 2.82], Larawag: [16.836, -34.29, 2.29], ZetSco: [16.909, -42.36, 3.62], EtaSco: [17.203, -43.24, 3.33], Sargas: [17.622, -43.0, 1.87], Girtab: [17.708, -39.03, 2.41], Shaula: [17.56, -37.1, 1.63],
  KausAustralis: [18.403, -34.38, 1.85], KausMedia: [18.35, -29.83, 2.7], KausBorealis: [18.466, -25.42, 2.81], Nunki: [18.921, -26.3, 2.02], Ascella: [19.043, -29.88, 2.59], PhiSgr: [18.761, -26.99, 3.17], TauSgr: [19.116, -27.67, 3.32], Alnasl: [18.097, -30.42, 2.99],
  Arcturus: [14.261, 19.18, -0.05], Izar: [14.75, 27.07, 2.37], Seginus: [14.535, 38.31, 3.03], Nekkar: [15.032, 40.39, 3.5], DelBoo: [15.258, 33.31, 3.47], RhoBoo: [14.531, 30.37, 3.58], Muphrid: [13.911, 18.4, 2.68],
  Spica: [13.42, -11.16, 0.97], Porrima: [12.694, -1.45, 2.74], Vindemiatrix: [13.036, 10.96, 2.83], Auva: [12.927, 3.4, 3.38], Heze: [13.578, -0.6, 3.37], Fomalhaut: [22.961, -29.62, 1.16], Alphecca: [15.578, 26.71, 2.23], Mirfak: [3.405, 49.86, 1.79], Algol: [3.136, 40.96, 2.12],
  Acrux: [12.443, -63.1, 0.77], Mimosa: [12.795, -59.69, 1.25], Gacrux: [12.519, -57.11, 1.59], Imai: [12.252, -58.75, 2.79], RigilKent: [14.66, -60.83, -0.27], Hadar: [14.064, -60.37, 0.61], Canopus: [6.399, -52.7, -0.74], Achernar: [1.629, -57.24, 0.46],
};
const FIGURES: [string, string][] = [
  ['Orion', 'Betelgeuse Bellatrix Mintaka Alnilam Alnitak Betelgeuse Meissa Bellatrix|Mintaka Rigel Saiph Alnitak'],
  ['The Big Dipper', 'Alkaid Mizar Alioth Megrez Phecda Merak Dubhe Megrez'],
  ['The Little Dipper', 'Polaris Yildun EpsUMi ZetUMi EtaUMi Pherkad Kochab ZetUMi'],
  ['Cassiopeia', 'Caph Schedar Navi Ruchbah Segin'],
  ['Cygnus', 'Deneb Sadr EtaCyg Albireo|DelCyg Sadr Aljanah'],
  ['Lyra', 'Vega Zet1Lyr Sheliak Sulafat Del2Lyr Zet1Lyr'],
  ['Aquila', 'Tarazed Altair Alshain TheAql|ZetAql Tarazed|Altair DelAql LamAql'],
  ['Leo', 'Regulus EtaLeo Algieba Adhafera MuLeo EpsLeo|Algieba Zosma Denebola Chertan Regulus|Zosma Chertan'],
  ['Gemini', 'Castor Mebsuta Tejat|Pollux Wasat Mekbuda Alhena|Castor Pollux'],
  ['Taurus', 'Elnath EpsTau GamTau Aldebaran ZetTau|GamTau LamTau|EpsTau Alcyone'],
  ['Canis Major', 'Mirzam Sirius Wezen Adhara|Wezen Aludra'],
  ['Auriga', 'Capella Menkalinan TheAur Elnath Hassaleh EpsAur Capella'],
  ['Pegasus', 'Alpheratz Scheat Markab Algenib Alpheratz|Markab Homam Enif'],
  ['Andromeda', 'Alpheratz DelAnd Mirach Almach'],
  ['Scorpius', 'Acrab Dschubba PiSco|Dschubba Antares TauSco Larawag ZetSco EtaSco Sargas Girtab Shaula'],
  ['The Teapot', 'Alnasl KausMedia KausBorealis PhiSgr Nunki TauSgr Ascella KausAustralis Alnasl|KausAustralis KausMedia PhiSgr Ascella'],
  ['Boötes', 'Muphrid Arcturus Izar DelBoo Nekkar Seginus RhoBoo Arcturus'],
  ['Virgo', 'Spica Porrima Auva Vindemiatrix|Auva Heze Spica'],
  ['The Southern Cross', 'Acrux Gacrux|Imai Mimosa'],
];
export const STARS = Object.values(S);
export const CONSTELLATIONS = FIGURES.map(([name, text]) => {
  const lines: [Star, Star][] = [];
  for (const run of text.split('|')) {
    const stars = run.split(' ').map((n) => S[n]);
    for (let i = 1; i < stars.length; i++) lines.push([stars[i - 1], stars[i]]);
  }
  return { name, lines };
});
