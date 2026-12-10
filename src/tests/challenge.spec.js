/*
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { restrictToDigits, sanitizeCode } from '../challenge.js'

describe('sanitizeCode', () => {
	it.each([
		['123456', '123456'],
		['123 456', '123456'],
		['12-34-56', '123456'],
		['abc', ''],
		['', ''],
	])('turns %p into %p', (value, expected) => {
		expect(sanitizeCode(value)).to.equal(expected)
	})
})

describe('restrictToDigits', () => {
	it('strips non-digits on input', () => {
		const input = document.createElement('input')
		restrictToDigits(input)

		input.value = '12a3 4'
		input.dispatchEvent(new Event('input'))

		expect(input.value).to.equal('1234')
	})

	it.each([
		['a digit typed into a full field', '1293456', 3, 3, '123456', 2],
		['a long code replacing the whole field', 'Code: 65432130', 14, 14, '654321', 6],
		['a paste in front of existing digits', '456789123', 6, 6, '456123', 3],
		['a drop that selects the inserted digits', '123456789', 3, 9, '123456', 6],
		['a space typed in the middle', '12 34', 3, 3, '1234', 2],
	])('limits %s to six digits', (_, value, selectionStart, selectionEnd, expected, expectedCaret) => {
		const input = document.createElement('input')
		restrictToDigits(input)

		input.value = value
		input.setSelectionRange(selectionStart, selectionEnd)
		input.dispatchEvent(new Event('input'))

		expect(input.value).to.equal(expected)
		expect(input.selectionStart).to.equal(expectedCaret)
	})

	it('leaves a digit-only value untouched', () => {
		const input = document.createElement('input')
		restrictToDigits(input)

		input.value = '123456'
		input.dispatchEvent(new Event('input'))

		expect(input.value).to.equal('123456')
	})
})
