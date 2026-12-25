import React from 'react';
import { Box } from '@mui/material';
import { passwordParts, PasswordPart } from '../../app/recordView';
import { colors } from '../theme/tokens';

/** Rakam mavi, sembol kehribar, harf yazının rengi: koyu zeminde hepsi 4.5:1'in çok üstünde (ARAYUZ_KURALLARI.md 5.16). */
const PART_COLORS: Record<PasswordPart['kind'], string | undefined> = {
  harf: undefined,
  rakam: colors.info,
  sembol: colors.warningText,
};

/**
 * Açık gösterilen parola: rakamlar ve semboller harflerden ayrı renkte (0 ile O, 1 ile l ayırt edilir). Parçalar arada
 * boşluk olmadan yan yana çizilir: seçip kopyalanan metin parolanın kendisidir. Yazı tipi ve boyutu kapsayıcıdan gelir.
 */
export function PasswordText({ password }: { password: string }) {
  return (
    <>
      {passwordParts(password).map((part, index) =>
        PART_COLORS[part.kind] ? (
          <Box component="span" key={index} sx={{ color: PART_COLORS[part.kind] }}>
            {part.text}
          </Box>
        ) : (
          <React.Fragment key={index}>{part.text}</React.Fragment>
        )
      )}
    </>
  );
}
