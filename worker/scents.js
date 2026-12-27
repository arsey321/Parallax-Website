/* The scents on the discovery-set page, in display order.
   `id` also makes the Square SKU: rose-hive -> 2ML-ROSE-HIVE.
   To release a scent, delete its `comingSoon` line. */
export const SCENTS = [
  { id: 'rose-hive', name: 'Rose Hive', reserve: 'umbra', pair: 'Rose', feel: 'Rose and honey. Warm, for after dark.', heart: 'Rose · Honey · Violet' },
  { id: 'rose-spark', name: 'Rose Spark', reserve: 'lucent', pair: 'Rose', feel: 'Rose at noon, struck with pink pepper. Bright, for daylight.', heart: 'Rose · Lavender · Sage' },
  { id: 'santal-eclipse', name: 'Santal Eclipse', reserve: 'umbra', pair: 'Santal', feel: 'Sandalwood at totality. Warm, for after dark.', heart: 'Sandalwood · Violet · Vanilla' },
  { id: 'santal-solstice', name: 'Santal Solstice', reserve: 'lucent', pair: 'Santal', feel: 'Winter sun on snow. Orange peel over sandalwood.', heart: 'Sandalwood · Iris · Violet' },
  { id: 'osmanthus-lacquer', name: 'Osmanthus Lacquer', reserve: 'umbra', pair: 'Osmanthus', feel: 'Osmanthus and apricot under a resinous gloss.', heart: 'Osmanthus · Apricot · Iris' },
  { id: 'osmanthus-teahouse', name: 'Osmanthus Teahouse', reserve: 'lucent', pair: 'Osmanthus', feel: 'Osmanthus steeped in tea. Bright, for daylight.', heart: 'Osmanthus · Tea · Iris' },
  { id: 'saffron-saddle', name: 'Saffron Saddle', reserve: 'umbra', pair: 'Saffron', feel: 'Saffron and leather, worn in.', heart: 'Saffron · Incense · Rose' },
  { id: 'saffron-sheen', name: 'Saffron Sheen', reserve: 'lucent', pair: 'Saffron', feel: 'Saffron, polished: citrus zest and iris.', heart: 'Saffron · Iris · Rose' },
  { id: 'vanilla-smolder', name: 'Vanilla Smolder', reserve: 'umbra', pair: 'Vanilla', feel: 'Vanilla over smoked woods and incense.', heart: 'Vanilla · Incense · Tonka' },
  { id: 'vanilla-quartz', name: 'Vanilla Quartz', reserve: 'lucent', pair: 'Vanilla', feel: 'Vanilla, cold and clear. Frosted bergamot over mineral.', heart: 'Vanilla · Iris' },
  { id: 'patchouli-cellar', name: 'Patchouli Cellar', reserve: 'umbra', pair: 'Patchouli', feel: 'The shadow side of Patchouli Aurora.', heart: '',
    comingSoon: true },
  { id: 'patchouli-aurora', name: 'Patchouli Aurora', reserve: 'lucent', pair: 'Patchouli', feel: 'Clear patchouli, at first light.', heart: 'Clear Patchouli · Rose' },
];

export const SET_SIZE = 6;

/* A scent shows as sold out when this many vials (or fewer) are left. */
export const SOLD_OUT_AT = 2;

export const SET_SKU = 'DISCOVERY-SET';
export const vialSku = (id) => '2ML-' + id.toUpperCase();

/* Lower 48 plus DC. No Alaska, Hawaii, territories or military mail. */
export const STATES = {
  AL: 'Alabama', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};
