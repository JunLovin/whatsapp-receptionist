import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['{apps,packages}/*/{src,test}/**/*.test.ts'],
          exclude: ['**/*.db.test.ts'],
        },
      },
      {
        test: { name: 'db', include: ['{apps,packages}/*/{src,test}/**/*.db.test.ts'] },
      },
    ],
  },
});
