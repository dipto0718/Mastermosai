import type { FigureName } from "./figures";

export type Picture = FigureName | "graph";

/**
 * Words that mean a lesson needs an exact picture, in English, Hindi and Bengali. A rule rather than the model's
 * choice: a wrong figure teaches the wrong thing, so one is only insisted on when the question is plainly about it.
 */
const RULES: [Picture, RegExp][] = [
  ["convex_lens", /\bconvex lens|उत्तल (लेंस|लेन्स)|উত্তল লেন্স/i],
  ["concave_lens", /\bconcave lens|अवतल (लेंस|लेन्स)|অবতল লেন্স/i],
  ["refraction", /\brefract(ion|ed)\b|snell'?s law|total internal reflection|अपवर्तन|প্রতিসরণ|প্রতিসৃত/i],
  ["reflection", /\blaws? of reflection|reflection of light|प्रकाश का परावर्तन|परावर्तन के नियम|আলোর প্রতিফলন|প্রতিফলনের সূত্র/i],
  ["parallel_circuit", /\b(resist\w*|circuits?|connected|combination)\b.*\bparallel\b|\bparallel (circuit|combination|resist\w*)|पार्श्वक्रम|সমান্তরাল (সমবায়|বর্তনী)/i],
  ["series_circuit", /\b(resist\w*|circuits?|connected|combination)\b.*\bseries\b|\bseries (circuit|combination|resist\w*)|\bohm'?s? law\b|श्रेणीक्रम|ओम का नियम|শ্রেণি সমবায়|শ্রেণী সমবায়|ওহমের সূত্র/i],
  ["number_line", /\bnumber ?line\b|संख्या रेखा|সংখ্যা ?রেখা/i],
  ["human_eye", /\bhuman eye\b|\b(structure|parts|diagram) of (the |an? )?eye\b|मानव (नेत्र|आँख|आंख)|मनुष्य की (आँख|आंख)|মানব ?চক্ষু|মানুষের চোখ|চোখের গঠন/i],
  ["plant_cell", /\bplant cell\b|पादप कोशिका|উদ্ভিদ ?কোষ/i],
  ["animal_cell", /\banimal cell\b|जंतु कोशिका|जन्तु कोशिका|প্রাণী ?কোষ/i],
  ["atom", /\bstructure of (an? |the )?(\w+ )?atom\b|\batomic structure\b|\bbohr'?s? (model|atom)|\belectron(ic)? configuration\b|परमाणु (की |का )?(संरचना|मॉडल)|পরমাণুর গঠন|ইলেকট্রন বিন্যাস/i],
  ["graph", /\b(graph|plot|sketch)\b.*(\by\s*=|\bf\s*\(\s*x|\bx\b|\bsin\b|\bcos\b|\btan\b)|(\by\s*=|\bsin x|\bcos x).*(\bgraph\b|ग्राफ|लेखाचित्र|आलेख|লেখচিত্র)/i],
];

/** The exact picture this question calls for, or null. The student's own words count first, then the planned topic. */
export function pictureFor(message: string, topic = ""): Picture | null {
  for (const source of [message, topic]) {
    const rule = RULES.find(([, words]) => words.test(source));
    if (rule) return rule[0];
  }
  return null;
}
