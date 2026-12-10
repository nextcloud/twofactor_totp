<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2024 Raphael Gradenwitz <raphael.gradenwitz@googlemail.com>
 * SPDX-FileCopyrightText: 2026 Christoph Wurst <christoph@winzerhof-wurst.at>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\TwoFactorTOTP\Unit\Service;

use OCA\TwoFactorTOTP\AuditLog\Operation;
use OCA\TwoFactorTOTP\Db\TotpSecret;
use OCA\TwoFactorTOTP\Db\TotpSecretMapper;
use OCA\TwoFactorTOTP\Event\StateChanged;
use OCA\TwoFactorTOTP\Service\ITotp;
use OCA\TwoFactorTOTP\Service\Totp;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Services\IAppConfig;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\IUser;
use OCP\Log\Audit\CriticalActionPerformedEvent;
use OCP\Security\ICrypto;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

final class TotpTest extends TestCase {

	private ICrypto $crypto;
	private IAppConfig $appConfig;

	protected function setUp(): void {
		$this->crypto = $this->createStub(ICrypto::class);
		$this->crypto->method('encrypt')->willReturnArgument(0);
		$this->appConfig = $this->createStub(IAppConfig::class);
	}

	private function buildTotp(TotpSecretMapper $secretMapper, ISecureRandom $random): Totp {
		return new Totp(
			$secretMapper,
			$this->crypto,
			$this->createStub(IEventDispatcher::class),
			$random,
			$this->appConfig,
		);
	}

	private function stubMapperWithoutSecret(): TotpSecretMapper {
		$secretMapper = $this->createStub(TotpSecretMapper::class);
		$secretMapper->method('getSecret')
			->willThrowException(new DoesNotExistException(''));
		$secretMapper->method('insert')->willReturnArgument(0);
		return $secretMapper;
	}

	private function mockMapperExpectingAlgorithm(string $expectedAlgorithm): TotpSecretMapper&MockObject {
		$secretMapper = $this->createMock(TotpSecretMapper::class);
		$secretMapper->method('getSecret')
			->willThrowException(new DoesNotExistException(''));
		$secretMapper->expects($this->once())
			->method('insert')
			->with($this->callback(function (TotpSecret $entity) use ($expectedAlgorithm): bool {
				$this->assertSame($expectedAlgorithm, $entity->getAlgorithm());
				return true;
			}))
			->willReturnArgument(0);
		return $secretMapper;
	}

	public function testCreateSecretStoresDefaultAlgorithm(): void {
		$this->appConfig->method('getAppValueString')->willReturn(ITotp::DEFAULT_ALGORITHM);
		$this->appConfig->method('getAppValueInt')->willReturn(ITotp::DEFAULT_SECRET_LENGTH);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturn(str_repeat('A', 32));
		$secretMapper = $this->mockMapperExpectingAlgorithm(ITotp::ALGORITHM_SHA1);
		$totp = $this->buildTotp($secretMapper, $random);

		$user = $this->createStub(IUser::class);
		$totp->createSecret($user);
	}

	public function testCreateSecretStoresConfiguredAlgorithm(): void {
		$this->appConfig->method('getAppValueString')->willReturn(ITotp::ALGORITHM_SHA256);
		$this->appConfig->method('getAppValueInt')->willReturn(ITotp::DEFAULT_SECRET_LENGTH);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturn(str_repeat('A', 32));
		$secretMapper = $this->mockMapperExpectingAlgorithm(ITotp::ALGORITHM_SHA256);
		$totp = $this->buildTotp($secretMapper, $random);

		$user = $this->createStub(IUser::class);
		$totp->createSecret($user);
	}

	public function testCreateSecretFallsBackToDefaultForInvalidAlgorithm(): void {
		$this->appConfig->method('getAppValueString')->willReturn('md5');
		$this->appConfig->method('getAppValueInt')->willReturn(ITotp::DEFAULT_SECRET_LENGTH);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturn(str_repeat('A', 32));
		$secretMapper = $this->mockMapperExpectingAlgorithm(ITotp::DEFAULT_ALGORITHM);
		$totp = $this->buildTotp($secretMapper, $random);

		$user = $this->createStub(IUser::class);
		$totp->createSecret($user);
	}

	public function testCreateSecretUsesConfiguredLength(): void {
		$this->appConfig->method('getAppValueString')->willReturn(ITotp::DEFAULT_ALGORITHM);
		$this->appConfig->method('getAppValueInt')->willReturn(64);
		$random = $this->createMock(ISecureRandom::class);
		$random->expects($this->once())
			->method('generate')
			->with(64, ISecureRandom::CHAR_UPPER . '234567')
			->willReturn(str_repeat('A', 64));
		$totp = $this->buildTotp($this->stubMapperWithoutSecret(), $random);

		$user = $this->createStub(IUser::class);
		$totp->createSecret($user);
	}

	public function testCreateSecretFallsBackToDefaultLengthWhenTooShort(): void {
		$this->appConfig->method('getAppValueString')->willReturn(ITotp::DEFAULT_ALGORITHM);
		$this->appConfig->method('getAppValueInt')->willReturn(5);
		$random = $this->createMock(ISecureRandom::class);
		$random->expects($this->once())
			->method('generate')
			->with(ITotp::DEFAULT_SECRET_LENGTH, ISecureRandom::CHAR_UPPER . '234567')
			->willReturn(str_repeat('A', ITotp::DEFAULT_SECRET_LENGTH));
		$totp = $this->buildTotp($this->stubMapperWithoutSecret(), $random);

		$user = $this->createStub(IUser::class);
		$totp->createSecret($user);
	}

	public function testCreateSecretFallsBackToDefaultLengthWhenTooLong(): void {
		$this->appConfig->method('getAppValueString')->willReturn(ITotp::DEFAULT_ALGORITHM);
		$this->appConfig->method('getAppValueInt')->willReturn(200);
		$random = $this->createMock(ISecureRandom::class);
		$random->expects($this->once())
			->method('generate')
			->with(ITotp::DEFAULT_SECRET_LENGTH, ISecureRandom::CHAR_UPPER . '234567')
			->willReturn(str_repeat('A', ITotp::DEFAULT_SECRET_LENGTH));
		$totp = $this->buildTotp($this->stubMapperWithoutSecret(), $random);

		$user = $this->createStub(IUser::class);
		$totp->createSecret($user);
	}

	private function buildTotpWithStoredSecret(int $state, IEventDispatcher $eventDispatcher): Totp {
		$secret = new TotpSecret();
		$secret->setState($state);
		$secretMapper = $this->createMock(TotpSecretMapper::class);
		$secretMapper->method('getSecret')->willReturn($secret);
		$secretMapper->expects($this->once())->method('delete')->with($secret);
		return new Totp(
			$secretMapper,
			$this->crypto,
			$eventDispatcher,
			$this->createStub(ISecureRandom::class),
			$this->appConfig,
		);
	}

	public function testDeleteSecretOfAbortedSetupDispatchesNoEvent(): void {
		$eventDispatcher = $this->createMock(IEventDispatcher::class);
		$eventDispatcher->expects($this->never())->method('dispatch');
		$eventDispatcher->expects($this->never())->method('dispatchTyped');
		$totp = $this->buildTotpWithStoredSecret(ITotp::STATE_CREATED, $eventDispatcher);

		$totp->deleteSecret($this->createStub(IUser::class));
	}

	public function testDeleteSecretOfEnabledSecretDispatchesStateChanged(): void {
		$eventDispatcher = $this->createMock(IEventDispatcher::class);
		$eventDispatcher->expects($this->once())
			->method('dispatch')
			->with(StateChanged::class, $this->callback(fn (StateChanged $event): bool => $event->isEnabled() === false));
		$totp = $this->buildTotpWithStoredSecret(ITotp::STATE_ENABLED, $eventDispatcher);

		$totp->deleteSecret($this->createStub(IUser::class));
	}

	public function testDeleteSecretOfEnabledSecretLogsAuditEvent(): void {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$eventDispatcher = $this->createMock(IEventDispatcher::class);
		$eventDispatcher->expects($this->once())
			->method('dispatchTyped')
			->with($this->callback(function (CriticalActionPerformedEvent $event): bool {
				$this->assertSame('Two-factor TOTP was disabled for user %s (by admin: %s)', $event->getLogMessage());
				$this->assertSame(['userId' => 'alice', 'byAdmin' => 'yes'], $event->getParameters());
				$this->assertSame(Operation::ProviderDisabled->value, $event->getOperation());
				return true;
			}));
		$totp = $this->buildTotpWithStoredSecret(ITotp::STATE_ENABLED, $eventDispatcher);

		$totp->deleteSecret($user, true);
	}

	public function testEnableLogsAuditEvent(): void {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$secretMapper = $this->createStub(TotpSecretMapper::class);
		$secretMapper->method('getSecret')->willReturn(new TotpSecret());
		$eventDispatcher = $this->createMock(IEventDispatcher::class);
		$eventDispatcher->expects($this->once())
			->method('dispatchTyped')
			->with($this->callback(function (CriticalActionPerformedEvent $event): bool {
				$this->assertSame('Two-factor TOTP was enabled for user %s', $event->getLogMessage());
				$this->assertSame(['userId' => 'alice'], $event->getParameters());
				$this->assertSame(Operation::ProviderEnabled->value, $event->getOperation());
				return true;
			}));
		$totp = $this->getMockBuilder(Totp::class)
			->setConstructorArgs([$secretMapper, $this->crypto, $eventDispatcher, $this->createStub(ISecureRandom::class), $this->appConfig])
			->onlyMethods(['validateSecret'])
			->getMock();
		$totp->expects($this->once())->method('validateSecret')->willReturn(true);

		$this->assertTrue($totp->enable($user, '123456'));
	}

	public function testEnableWithInvalidCodeLogsNothing(): void {
		$secretMapper = $this->createStub(TotpSecretMapper::class);
		$secretMapper->method('getSecret')->willReturn(new TotpSecret());
		$eventDispatcher = $this->createMock(IEventDispatcher::class);
		$eventDispatcher->expects($this->never())->method('dispatchTyped');
		$totp = $this->getMockBuilder(Totp::class)
			->setConstructorArgs([$secretMapper, $this->crypto, $eventDispatcher, $this->createStub(ISecureRandom::class), $this->appConfig])
			->onlyMethods(['validateSecret'])
			->getMock();
		$totp->expects($this->once())->method('validateSecret')->willReturn(false);

		$this->assertFalse($totp->enable($this->createStub(IUser::class), '000000'));
	}
}
