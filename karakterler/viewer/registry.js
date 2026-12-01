// Karakter kaydı: bütün sahneler karakterleri buradan, yani aynı kaynak dosyalardan çağırır.
import { createAli } from '../src/characters/Ali.js';
import { createTiktak } from '../src/characters/Tiktak.js';

export const CHARACTERS = {
  ali: { label: 'Ali', create: createAli },
  tiktak: { label: 'Tiktak', create: createTiktak },
};
