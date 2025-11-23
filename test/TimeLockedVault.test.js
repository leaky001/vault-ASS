const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("TimeLockedVault", function () {
  let TimeLockedVault;
  let timeLockedVault;
  let owner;
  let user1;
  let user2;

  const ONE_DAY = 86400; // 1 day in seconds
  const ONE_WEEK = 604800; // 1 week in seconds

  beforeEach(async function () {
    // Get signers
    [owner, user1, user2] = await ethers.getSigners();

    // Deploy contract
    TimeLockedVault = await ethers.getContractFactory("TimeLockedVault");
    timeLockedVault = await TimeLockedVault.deploy();
    await timeLockedVault.waitForDeployment();
  });

  describe("Deployment", function () {
    it("Should deploy successfully", async function () {
      expect(await timeLockedVault.getAddress()).to.be.properAddress;
    });
  });

  describe("Deposit", function () {
    it("Should allow deposit with future unlock time", async function () {
      const unlockTime = (await time.latest()) + ONE_WEEK;
      const depositAmount = ethers.parseEther("1");

      await expect(
        timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount })
      )
        .to.emit(timeLockedVault, "FundsDeposited")
        .withArgs(user1.address, depositAmount, unlockTime);

      const [amount, storedUnlockTime] = await timeLockedVault.getLockedFunds(user1.address);
      expect(amount).to.equal(depositAmount);
      expect(storedUnlockTime).to.equal(unlockTime);
    });

    it("Should reject deposit with zero amount", async function () {
      const unlockTime = (await time.latest()) + ONE_WEEK;

      await expect(
        timeLockedVault.connect(user1).deposit(unlockTime, { value: 0 })
      ).to.be.revertedWith("Deposit amount must be greater than 0");
    });

    it("Should reject deposit with past unlock time", async function () {
      const unlockTime = (await time.latest()) - ONE_DAY;
      const depositAmount = ethers.parseEther("1");

      await expect(
        timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount })
      ).to.be.revertedWith("Unlock time must be in the future");
    });

    it("Should reject second deposit from same user", async function () {
      const unlockTime = (await time.latest()) + ONE_WEEK;
      const depositAmount = ethers.parseEther("1");

      // First deposit
      await timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount });

      // Second deposit should fail
      await expect(
        timeLockedVault.connect(user1).deposit(unlockTime + ONE_DAY, { value: depositAmount })
      ).to.be.revertedWith("User already has locked funds");
    });

    it("Should allow deposits from different users", async function () {
      const unlockTime = (await time.latest()) + ONE_WEEK;
      const depositAmount = ethers.parseEther("1");

      await timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount });
      await timeLockedVault.connect(user2).deposit(unlockTime, { value: depositAmount });

      const [amount1] = await timeLockedVault.getLockedFunds(user1.address);
      const [amount2] = await timeLockedVault.getLockedFunds(user2.address);

      expect(amount1).to.equal(depositAmount);
      expect(amount2).to.equal(depositAmount);
    });
  });

  describe("Withdraw", function () {
    let unlockTime;
    let depositAmount;

    beforeEach(async function () {
      unlockTime = (await time.latest()) + ONE_WEEK;
      depositAmount = ethers.parseEther("1");
      await timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount });
    });

    it("Should reject withdrawal before unlock time", async function () {
      await expect(
        timeLockedVault.connect(user1).withdraw()
      ).to.be.revertedWith("Funds are still locked");
    });

    it("Should allow withdrawal after unlock time", async function () {
      // Advance time past unlock time
      await time.increaseTo(unlockTime + 1);

      const initialBalance = await ethers.provider.getBalance(user1.address);

      await expect(timeLockedVault.connect(user1).withdraw())
        .to.emit(timeLockedVault, "FundsWithdrawn")
        .withArgs(user1.address, depositAmount);

      const finalBalance = await ethers.provider.getBalance(user1.address);
      // Balance should increase (accounting for gas costs)
      expect(finalBalance).to.be.gt(initialBalance);

      // Check that funds are cleared
      const [amount] = await timeLockedVault.getLockedFunds(user1.address);
      expect(amount).to.equal(0);
    });

    it("Should reject withdrawal for user with no locked funds", async function () {
      await expect(
        timeLockedVault.connect(user2).withdraw()
      ).to.be.revertedWith("No funds locked for this user");
    });

    it("Should reject double withdrawal", async function () {
      // Advance time past unlock time
      await time.increaseTo(unlockTime + 1);

      // First withdrawal should succeed
      await timeLockedVault.connect(user1).withdraw();

      // Second withdrawal should fail
      await expect(
        timeLockedVault.connect(user1).withdraw()
      ).to.be.revertedWith("No funds locked for this user");
    });
  });

  describe("View Functions", function () {
    let unlockTime;
    let depositAmount;

    beforeEach(async function () {
      unlockTime = (await time.latest()) + ONE_WEEK;
      depositAmount = ethers.parseEther("1");
      await timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount });
    });

    describe("getLockedFunds", function () {
      it("Should return correct locked funds info", async function () {
        const [amount, storedUnlockTime] = await timeLockedVault.getLockedFunds(user1.address);
        expect(amount).to.equal(depositAmount);
        expect(storedUnlockTime).to.equal(unlockTime);
      });

      it("Should return zero for user with no locked funds", async function () {
        const [amount, storedUnlockTime] = await timeLockedVault.getLockedFunds(user2.address);
        expect(amount).to.equal(0);
        expect(storedUnlockTime).to.equal(0);
      });
    });

    describe("canWithdraw", function () {
      it("Should return false before unlock time", async function () {
        const canWithdrawBefore = await timeLockedVault.canWithdraw(user1.address);
        expect(canWithdrawBefore).to.be.false;
      });

      it("Should return true after unlock time", async function () {
        await time.increaseTo(unlockTime + 1);
        const canWithdrawAfter = await timeLockedVault.canWithdraw(user1.address);
        expect(canWithdrawAfter).to.be.true;
      });

      it("Should return false for user with no locked funds", async function () {
        const canWithdraw = await timeLockedVault.canWithdraw(user2.address);
        expect(canWithdraw).to.be.false;
      });
    });

    describe("getRemainingLockTime", function () {
      it("Should return remaining time before unlock", async function () {
        const remainingTime = await timeLockedVault.getRemainingLockTime(user1.address);
        expect(remainingTime).to.be.closeTo(ONE_WEEK, 10); // Allow small time variance
      });

      it("Should return zero after unlock time", async function () {
        await time.increaseTo(unlockTime + 1);
        const remainingTime = await timeLockedVault.getRemainingLockTime(user1.address);
        expect(remainingTime).to.equal(0);
      });

      it("Should return zero for user with no locked funds", async function () {
        const remainingTime = await timeLockedVault.getRemainingLockTime(user2.address);
        expect(remainingTime).to.equal(0);
      });
    });
  });

  describe("Edge Cases", function () {
    it("Should handle exact unlock time", async function () {
      const unlockTime = (await time.latest()) + ONE_DAY;
      const depositAmount = ethers.parseEther("1");

      await timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount });

      // Advance to exact unlock time
      await time.increaseTo(unlockTime);

      // Withdrawal should be allowed at exact unlock time
      const canWithdraw = await timeLockedVault.canWithdraw(user1.address);
      expect(canWithdraw).to.be.true;

      // Should be able to withdraw
      await expect(timeLockedVault.connect(user1).withdraw()).to.not.be.reverted;
    });

    it("Should handle very long lock times", async function () {
      const unlockTime = (await time.latest()) + (365 * 24 * 60 * 60); // 1 year
      const depositAmount = ethers.parseEther("1");

      await expect(
        timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount })
      ).to.not.be.reverted;
    });

    it("Should handle very short lock times", async function () {
      const unlockTime = (await time.latest()) + 10; // 10 seconds in future to account for block time
      const depositAmount = ethers.parseEther("1");

      await expect(
        timeLockedVault.connect(user1).deposit(unlockTime, { value: depositAmount })
      ).to.not.be.reverted;
    });
  });
});
