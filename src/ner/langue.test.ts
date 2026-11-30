import { describe, it, expect } from 'vitest';
import { detecterLangue } from './langue';

describe('detecterLangue', () => {
  it('reconnaît un rapport en français', () => {
    const texte = "Mme Lambert consulte pour un état anxieux associé à des troubles du sommeil. Elle est mariée et vit à Paris avec ses deux enfants.";
    expect(detecterLangue(texte, 'en')).toEqual({ langue: 'fr', sure: true });
  });

  it('reconnaît un rapport en anglais', () => {
    const texte = 'Ms. Carter presents with recurrent anxiety and sleep difficulties. She is married to Daniel Carter, a teacher at the local high school.';
    expect(detecterLangue(texte, 'fr')).toEqual({ langue: 'en', sure: true });
  });

  it('ne se laisse pas tromper par des noms propres ou des noms de tests', () => {
    const texte = 'Le score à la Wechsler Memory Scale et au Boston Naming Test est dans la norme pour son âge. Il ne présente pas de trouble.';
    expect(detecterLangue(texte).langue).toBe('fr');
  });

  it('ne tranche pas sur un texte trop court ou sans indice, et garde la langue par défaut', () => {
    expect(detecterLangue('Sophie Lambert, 14/03/1989', 'en')).toEqual({ langue: 'en', sure: false });
    expect(detecterLangue('', 'fr')).toEqual({ langue: 'fr', sure: false });
  });

  it('ne tranche pas sur un mélange équilibré', () => {
    const texte = 'The patient and the family. Le patient et la famille.';
    expect(detecterLangue(texte, 'fr').sure).toBe(false);
  });
});
