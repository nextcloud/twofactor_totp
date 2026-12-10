<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\TwoFactorTOTP\Unit\AuditLog;

use OCA\TwoFactorTOTP\AuditLog\Operation;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class OperationTest extends TestCase {

	public static function operationProvider(): array {
		return array_map(static fn (Operation $operation): array => [$operation], Operation::cases());
	}

	#[DataProvider('operationProvider')]
	public function testOperationIdMatchesServerFormat(Operation $operation): void {
		$this->assertMatchesRegularExpression('/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/', $operation->value);
	}

	public function testEventCarriesMessageParametersAndOperation(): void {
		$event = Operation::ProviderEnabled->event('Two-factor TOTP was enabled for user %s', ['userId' => 'alice']);

		$this->assertSame('Two-factor TOTP was enabled for user %s', $event->getLogMessage());
		$this->assertSame(['userId' => 'alice'], $event->getParameters());
		$this->assertFalse($event->getObfuscateParameters());
		$this->assertSame('twofactor_totp.provider.enabled', $event->getOperation());
	}

	public function testNullParameterBecomesEmptyString(): void {
		$event = Operation::ProviderDisabled->event('%s %s', ['userId' => null, 'byAdmin' => 'no']);

		$this->assertSame(['userId' => '', 'byAdmin' => 'no'], $event->getParameters());
	}
}
