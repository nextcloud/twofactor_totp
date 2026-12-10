/*
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const CODE_LENGTH = 6

/**
 * Remove every non-digit character from a TOTP code
 *
 * @param {string} value the raw input value
 * @return {string}
 */
export function sanitizeCode(value) {
	return value.replace(/\D/g, '')
}

/**
 * Keep at most CODE_LENGTH digits in the given input while the user types or pastes.
 * Replaces maxlength, which would cut a pasted code before its separators are removed.
 *
 * @param {HTMLInputElement} input the TOTP code input
 */
export function restrictToDigits(input) {
	input.addEventListener('input', () => {
		const caret = input.selectionEnd
		const tail = sanitizeCode(input.value.slice(caret))
		const head = sanitizeCode(input.value.slice(0, caret)).slice(0, Math.max(0, CODE_LENGTH - tail.length))
		const sanitized = (head + tail).slice(0, CODE_LENGTH)
		if (sanitized !== input.value) {
			input.value = sanitized
			input.setSelectionRange(head.length, head.length)
		}
	})
}
