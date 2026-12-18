/*
 * SPDX-FileCopyrightText: 2019 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { recommended } from '@nextcloud/eslint-config'
import vue from 'eslint-plugin-vue'
import chaiFriendly from 'eslint-plugin-chai-friendly'

export default [
	...recommended,
	...vue.configs['flat/recommended'],
	{
		files: ['src/**/*.js', 'src/**/*.vue'],
		plugins: { 'chai-friendly': chaiFriendly },
		// eslint-plugin-chai-friendly v1 ships legacy configs only; apply its recommended rules directly
		rules: chaiFriendly.configs.recommended.rules,
	},
	{
		files: ['src/tests/**/*.js'],
		languageOptions: {
			globals: {
				describe: 'readonly',
				it: 'readonly',
				expect: 'readonly',
				vi: 'readonly',
				beforeEach: 'readonly',
				afterEach: 'readonly',
				beforeAll: 'readonly',
				afterAll: 'readonly',
			},
		},
	},
	{
		rules: {
			// v-model:arg is valid Vue 3 syntax; the Vue 2 rule from @nextcloud must be disabled
			'vue/no-v-model-argument': 'off',
		},
	},
]
