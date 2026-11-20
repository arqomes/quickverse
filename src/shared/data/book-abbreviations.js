// src/shared/data/book-abbreviations.js - Abreviaturas curtas dos livros (ordem canónica)
// Usadas onde o espaço é pouco: referências cruzadas no fim do versículo.

const ABBREVIATIONS = {
  pt: ('Gn Êx Lv Nm Dt Js Jz Rt 1Sm 2Sm 1Rs 2Rs 1Cr 2Cr Ed Ne Et Jó Sl Pv Ec Ct Is Jr Lm Ez Dn Os Jl Am Ob Jn Mq Na Hc Sf Ag Zc Ml '
    + 'Mt Mc Lc Jo At Rm 1Co 2Co Gl Ef Fp Cl 1Ts 2Ts 1Tm 2Tm Tt Fm Hb Tg 1Pe 2Pe 1Jo 2Jo 3Jo Jd Ap').split(' '),
  en: ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan '
    + 'Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess '
    + '1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev').split(' '),
  es: ('Gn Éx Lv Nm Dt Jos Jue Rt 1S 2S 1R 2R 1Cr 2Cr Esd Neh Est Job Sal Pr Ec Cnt Is Jer Lm Ez Dn Os Jl Am Abd Jon Mi Nah Hab Sof '
    + 'Hag Zac Mal Mt Mr Lc Jn Hch Ro 1Co 2Co Gá Ef Flp Col 1Ts 2Ts 1Ti 2Ti Tit Flm He Stg 1P 2P 1Jn 2Jn 3Jn Jud Ap').split(' ')
};

/** Abreviatura do livro na posição `order` (1 = Gênesis) */
function bookAbbreviation(order, language = 'pt') {
  const list = ABBREVIATIONS[language] || ABBREVIATIONS.pt;
  return list[order - 1] || '';
}

module.exports = { ABBREVIATIONS, bookAbbreviation };
