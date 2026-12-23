import {defineConfig,globalIgnores} from 'eslint/config'
import ts from 'typescript-eslint'
import react from 'eslint-plugin-react'
import hooks from 'eslint-plugin-react-hooks'
import a11y from 'eslint-plugin-jsx-a11y'
import imports from 'eslint-plugin-import'

export default defineConfig([
 globalIgnores(['dist/**','out/**','.wrangler/**','.sites-runtime/**','outputs/**','work/**','scripts/worker-tag.js']),
 ...ts.configs.recommended,
 {
  files:['**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
  plugins:{react,'react-hooks':hooks,'jsx-a11y':a11y,import:imports},
  settings:{react:{version:'detect'}},
  rules:{
   ...react.configs.recommended.rules,
   ...hooks.configs.recommended.rules,
   'react/react-in-jsx-scope':'off',
   'react/prop-types':'off',
   'react/no-unknown-property':'off',
   'react/jsx-no-target-blank':'off',
   'import/no-anonymous-default-export':'warn',
   'jsx-a11y/alt-text':['warn',{elements:['img'],img:['Image']}],
   'jsx-a11y/aria-props':'warn',
   'jsx-a11y/aria-proptypes':'warn',
   'jsx-a11y/aria-unsupported-elements':'warn',
   'jsx-a11y/role-has-required-aria-props':'warn',
   'jsx-a11y/role-supports-aria-props':'warn',
   '@typescript-eslint/no-unused-vars':'warn',
   '@typescript-eslint/no-unused-expressions':'warn'
  }
 }
])
