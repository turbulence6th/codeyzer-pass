import * as languages from './languages';
import { compileKeywords } from './match';

/**
 * Bütün dillerin birleşimi: sayfanın dili seçilmez (alan adları çoğu sitede İngilizce, yazılar sayfanın dilinde,
 * `<html lang>` çoğu şablonda yanlış). İçerik betiği her sayfada çalışır: eşleştirici modül yüklenirken bir kez kurulur.
 */
export const FIELD_KEYWORDS = compileKeywords(Object.values(languages));

export { compileKeywords, words, type CategoryMatcher, type KeywordMatcher } from './match';
export type { FieldKeywords, KeywordCategory } from './types';
