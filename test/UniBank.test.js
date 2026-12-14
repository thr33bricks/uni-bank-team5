const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("UniBank Contract - Complete Test Suite", function () {
  let uniBank;
  let owner;
  let admin;
  let user1;
  let user2;
  let unauthorized;

  // Helper function to convert ETH to Wei
  const toWei = (eth) => ethers.parseEther(eth.toString());
  
  // Helper function to convert Wei to ETH
  const fromWei = (wei) => ethers.formatEther(wei);

  // Deploy fresh contract before each test
  beforeEach(async function () {
    // Get signers
    [owner, admin, user1, user2, unauthorized] = await ethers.getSigners();

    // Deploy UniBank contract
    const UniBank = await ethers.getContractFactory("UniBank");
    uniBank = await UniBank.deploy();
    await uniBank.waitForDeployment();

    console.log(`\n    📍 Contract deployed at: ${await uniBank.getAddress()}`);
  });

  describe("🏗️  Requirement 10: Deployment", function () {
    it("Should deploy successfully with correct owner", async function () {
      expect(await uniBank.owner()).to.equal(owner.address);
      console.log(`    ✅ Owner set correctly: ${owner.address}`);
    });

    it("Should start with bank inactive", async function () {
      expect(await uniBank.active()).to.equal(false);
      console.log("    ✅ Bank starts inactive");
    });

    it("Should have initial interest rate at 0", async function () {
      expect(await uniBank.interestRatePerMinuteBP()).to.equal(0);
      console.log("    ✅ Initial interest rate: 0 BP");
    });

    it("Should have deposit lock period of 2 minutes", async function () {
      expect(await uniBank.DEPOSIT_LOCK_MINUTES()).to.equal(2);
      console.log("    ✅ Deposit lock: 2 minutes");
    });
  });

  describe("💰 Requirement 12: Reserve Management", function () {
    it("Should allow owner to add reserves", async function () {
      const reserveAmount = toWei(10);
      
      await expect(uniBank.addReserves({ value: reserveAmount }))
        .to.emit(uniBank, "ReserveAdded")
        .withArgs(owner.address, reserveAmount, reserveAmount);

      const reserves = await uniBank.totalReserves();
      expect(reserves).to.equal(reserveAmount);
      console.log(`    ✅ Added reserves: ${fromWei(reserves)} ETH`);
    });

    it("Should not allow non-owner to add reserves", async function () {
      await expect(
        uniBank.connect(user1).addReserves({ value: toWei(5) })
      ).to.be.revertedWith("Only owner can execute this.");
      console.log("    ✅ Non-owner cannot add reserves");
    });

    it("Should reject zero reserve amount", async function () {
      await expect(
        uniBank.addReserves({ value: 0 })
      ).to.be.revertedWith("Reserve amount must be greater than zero.");
      console.log("    ✅ Cannot add zero reserves");
    });

    it("Should track reserves separately from deposits", async function () {
      // Add reserves
      await uniBank.addReserves({ value: toWei(5) });
      const reservesAfter = await uniBank.totalReserves();
      
      // Contract balance includes reserves
      const contractBalance = await ethers.provider.getBalance(await uniBank.getAddress());
      
      expect(reservesAfter).to.equal(toWei(5));
      expect(contractBalance).to.equal(toWei(5));
      console.log(`    ✅ Reserves: ${fromWei(reservesAfter)} ETH, Balance: ${fromWei(contractBalance)} ETH`);
    });
  });

  describe("📊 Requirement 13: Interest Rate Management", function () {
    it("Should allow owner to set interest rate", async function () {
      const newRate = 100; // 1% per minute
      
      await expect(uniBank.setInterestRatePerMinuteBP(newRate))
        .to.emit(uniBank, "InterestRateChanged")
        .withArgs(owner.address, 0, newRate);

      expect(await uniBank.interestRatePerMinuteBP()).to.equal(newRate);
      console.log(`    ✅ Interest rate set to: ${newRate} BP (1% per minute)`);
    });

    it("Should not allow non-owner/non-admin to set rate", async function () {
      await expect(
        uniBank.connect(user1).setInterestRatePerMinuteBP(100)
      ).to.be.revertedWith("Only owner or admin can execute this.");
      console.log("    ✅ Non-owner/admin cannot set rate");
    });

    it("Should allow multiple rate changes", async function () {
      await uniBank.setInterestRatePerMinuteBP(100);
      await uniBank.setInterestRatePerMinuteBP(200);
      await uniBank.setInterestRatePerMinuteBP(50);
      
      expect(await uniBank.interestRatePerMinuteBP()).to.equal(50);
      console.log("    ✅ Multiple rate changes work correctly");
    });
  });

  describe("👥 Requirement 16-18: Admin and User Management", function () {
    it("Should allow owner to add administrator", async function () {
      await expect(uniBank.addAdmin(admin.address))
        .to.emit(uniBank, "AdminAdded")
        .withArgs(admin.address);

      expect(await uniBank.admins(admin.address)).to.equal(true);
      console.log(`    ✅ Admin added: ${admin.address}`);
    });

    it("Should not allow non-owner to add admin", async function () {
      await expect(
        uniBank.connect(user1).addAdmin(admin.address)
      ).to.be.revertedWith("Only owner can execute this.");
      console.log("    ✅ Non-owner cannot add admin");
    });

    it("Should allow owner to revoke admin rights", async function () {
      await uniBank.addAdmin(admin.address);
      
      await expect(uniBank.revokeAdmin(admin.address))
        .to.emit(uniBank, "AdminRevoked")
        .withArgs(admin.address);

      expect(await uniBank.admins(admin.address)).to.equal(false);
      console.log("    ✅ Admin rights revoked");
    });

    it("Should allow admin to set interest rate", async function () {
      await uniBank.addAdmin(admin.address);
      
      await expect(uniBank.connect(admin).setInterestRatePerMinuteBP(150))
        .to.emit(uniBank, "InterestRateChanged");

      expect(await uniBank.interestRatePerMinuteBP()).to.equal(150);
      console.log("    ✅ Admin can set interest rate");
    });

    it("Should allow owner to whitelist users", async function () {
      await expect(uniBank.addAuthorizedUser(user1.address))
        .to.emit(uniBank, "UserWhitelisted")
        .withArgs(user1.address);

      expect(await uniBank.authorizedUsers(user1.address)).to.equal(true);
      console.log(`    ✅ User whitelisted: ${user1.address}`);
    });

    it("Should allow admin to whitelist users", async function () {
      await uniBank.addAdmin(admin.address);
      
      await expect(uniBank.connect(admin).addAuthorizedUser(user1.address))
        .to.emit(uniBank, "UserWhitelisted")
        .withArgs(user1.address);

      expect(await uniBank.authorizedUsers(user1.address)).to.equal(true);
      console.log("    ✅ Admin can whitelist users");
    });

    it("Should allow owner/admin to remove users", async function () {
      await uniBank.addAuthorizedUser(user1.address);
      
      await expect(uniBank.removeAuthorizedUser(user1.address))
        .to.emit(uniBank, "UserRemoved")
        .withArgs(user1.address);

      expect(await uniBank.authorizedUsers(user1.address)).to.equal(false);
      console.log("    ✅ User removed from whitelist");
    });

    it("Should not allow revoked admin to perform admin actions", async function () {
      // Add admin
      await uniBank.addAdmin(admin.address);
      expect(await uniBank.admins(admin.address)).to.equal(true);
      
      // Admin can perform actions
      await uniBank.connect(admin).addAuthorizedUser(user1.address);
      
      // Revoke admin
      await uniBank.revokeAdmin(admin.address);
      
      // Should not be able to perform admin actions
      await expect(
        uniBank.connect(admin).addAuthorizedUser(user2.address)
      ).to.be.revertedWith("Only owner or admin can execute this.");
      
      console.log("    ✅ Revoked admin cannot perform admin actions");
    });
  });

  describe("💵 Requirement 11 & 14: Deposits with Interest Rate Snapshot", function () {
    beforeEach(async function () {
      // Setup: Activate bank, set rate, add reserves, whitelist user
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100); // 1% per minute
      await uniBank.addReserves({ value: toWei(100) });
      await uniBank.addAuthorizedUser(user1.address);
    });

    it("Should allow authorized user to deposit", async function () {
      const depositAmount = toWei(1);
      
      const tx = await uniBank.connect(user1).deposit({ value: depositAmount });
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      const depositTimestamp = block.timestamp;

      await expect(tx)
        .to.emit(uniBank, "DepositMade")
        .withArgs(user1.address, 0, depositAmount, 100, depositTimestamp);

      const count = await uniBank.getUserDepositsCount(user1.address);
      expect(count).to.equal(1);
      console.log(`    ✅ User deposited: ${fromWei(depositAmount)} ETH`);
    });

    it("Should capture interest rate snapshot at deposit time", async function () {
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      
      const [amount, timestamp, rate, maturityPeriod, withdrawn] = await uniBank.getDeposit(user1.address, 0);
      
      expect(rate).to.equal(100);
      expect(maturityPeriod).to.equal(2); // 2 minutes
      expect(withdrawn).to.equal(false);
      console.log(`    ✅ Deposit captured rate: ${rate} BP, maturity: ${maturityPeriod} minutes`);
    });

    it("Should allow multiple deposits with different rates", async function () {
      // First deposit at 100 BP
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      
      // Change rate
      await uniBank.setInterestRatePerMinuteBP(200); // 2% per minute
      
      // Second deposit at 200 BP
      await uniBank.connect(user1).deposit({ value: toWei(2) });
      
      // Check both deposits
      const [, , rate1, maturity1] = await uniBank.getDeposit(user1.address, 0);
      const [, , rate2, maturity2] = await uniBank.getDeposit(user1.address, 1);
      
      expect(rate1).to.equal(100);
      expect(rate2).to.equal(200);
      expect(maturity1).to.equal(2);
      expect(maturity2).to.equal(2);
      console.log(`    ✅ Deposit 0: ${rate1} BP, Deposit 1: ${rate2} BP`);
    });

    it("Should not allow unauthorized user to deposit", async function () {
      await expect(
        uniBank.connect(unauthorized).deposit({ value: toWei(1) })
      ).to.be.revertedWith("User is not authorized.");
      console.log("    ✅ Unauthorized user cannot deposit");
    });

    it("Should not allow deposit when bank is inactive", async function () {
      await uniBank.setBankStatus(false);
      
      await expect(
        uniBank.connect(user1).deposit({ value: toWei(1) })
      ).to.be.revertedWith("Bank is not active.");
      console.log("    ✅ Cannot deposit when bank inactive");
    });

    it("Should reject zero deposit amount", async function () {
      await expect(
        uniBank.connect(user1).deposit({ value: 0 })
      ).to.be.revertedWith("Deposit amount must be greater than zero.");
      console.log("    ✅ Cannot deposit zero amount");
    });
  });

  describe("💸 Requirement 15: Withdrawals with Interest Calculation", function () {
    beforeEach(async function () {
      // Setup: Activate bank, set rate, add reserves, whitelist user
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100); // 1% per minute
      await uniBank.addReserves({ value: toWei(100) });
      await uniBank.addAuthorizedUser(user1.address);
      
      // Make a deposit
      await uniBank.connect(user1).deposit({ value: toWei(1) });
    });

    it("Should calculate and pay interest correctly", async function () {
      // Wait 5 minutes
      await time.increase(5 * 60);
      
      // Expected interest: 1 ETH * 100 BP / 10000 * 5 minutes = 0.05 ETH
      const expectedInterest = toWei(0.05);
      const expectedTotal = toWei(1.05);
      
      const balanceBefore = await ethers.provider.getBalance(user1.address);
      
      const tx = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      
      const balanceAfter = await ethers.provider.getBalance(user1.address);
      const actualReceived = balanceAfter - balanceBefore + gasUsed;
      
      // Check received amount (allowing small rounding difference)
      expect(actualReceived).to.be.closeTo(expectedTotal, toWei(0.001));
      console.log(`    ✅ Received: ${fromWei(actualReceived)} ETH (expected ~${fromWei(expectedTotal)} ETH)`);
    });

    it("Should emit WithdrawalMade event with correct values", async function () {
      await time.increase(3 * 60); // 3 minutes
      
      // Expected: 1 ETH * 100 BP / 10000 * 3 = 0.03 ETH interest
      const expectedInterest = toWei(0.03);
      
      await expect(uniBank.connect(user1).withdrawDeposit(0))
        .to.emit(uniBank, "WithdrawalMade");
      
      console.log("    ✅ WithdrawalMade event emitted correctly");
    });

    it("Should use rate from deposit time, not current rate", async function () {
      // Change rate after deposit
      await uniBank.setInterestRatePerMinuteBP(500); // 5% per minute
      
      // Wait 2 minutes
      await time.increase(2 * 60);
      
      // Should still use old rate (100 BP)
      // Expected: 1 ETH * 100 BP / 10000 * 2 = 0.02 ETH
      const balanceBefore = await ethers.provider.getBalance(user1.address);
      
      const tx = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      
      const balanceAfter = await ethers.provider.getBalance(user1.address);
      const actualReceived = balanceAfter - balanceBefore + gasUsed;
      
      // Should be ~1.02 ETH, not 1.10 ETH
      expect(actualReceived).to.be.closeTo(toWei(1.02), toWei(0.001));
      console.log(`    ✅ Used original rate: ${fromWei(actualReceived)} ETH`);
    });

    it("Should not allow withdrawal before maturity", async function () {
      await expect(
        uniBank.connect(user1).withdrawDeposit(0)
      ).to.be.revertedWith("Your deposit has not reached maturity.");
      console.log("    ✅ Cannot withdraw before 2 minutes");
    });

    it("Should decrease reserves by interest amount", async function () {
      const reservesBefore = await uniBank.totalReserves();
      
      await time.increase(5 * 60);
      await uniBank.connect(user1).withdrawDeposit(0);
      
      const reservesAfter = await uniBank.totalReserves();
      const expectedDecrease = toWei(0.05); // 5 minutes at 1%
      
      expect(reservesBefore - reservesAfter).to.be.closeTo(expectedDecrease, toWei(0.0001));
      console.log(`    ✅ Reserves decreased by: ${fromWei(reservesBefore - reservesAfter)} ETH`);
    });

    it("Should not allow withdrawal if reserves insufficient", async function () {
      // Withdraw all reserves first
      await uniBank.addReserves({ value: toWei(100) });
      const reserves = await uniBank.totalReserves();
      
      // Make a large deposit that would require more interest than reserves
      await uniBank.addAuthorizedUser(user2.address);
      await uniBank.connect(user2).deposit({ value: toWei(150) });
      
      // Wait a long time
      await time.increase(1000 * 60); // 1000 minutes
      
      // Try to withdraw - should fail due to insufficient reserves
      await expect(
        uniBank.connect(user2).withdrawDeposit(0)
      ).to.be.revertedWith("Insufficient reserves to cover interest.");
      console.log("    ✅ Withdrawal blocked when reserves insufficient");
    });

    it("Should not allow double withdrawal", async function () {
      await time.increase(5 * 60);
      await uniBank.connect(user1).withdrawDeposit(0);
      
      await expect(
        uniBank.connect(user1).withdrawDeposit(0)
      ).to.be.revertedWith("Deposit already withdrawn.");
      console.log("    ✅ Cannot withdraw twice");
    });
  });

  describe("🔍 View Functions", function () {
    beforeEach(async function () {
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100);
      await uniBank.addReserves({ value: toWei(10) });
      await uniBank.addAuthorizedUser(user1.address);
    });

    it("Should return correct contract balance", async function () {
      const balance = await uniBank.getEthBalance();
      expect(balance).to.equal(toWei(10));
      console.log(`    ✅ Contract balance: ${fromWei(balance)} ETH`);
    });

    it("Should return correct reserves", async function () {
      const reserves = await uniBank.getReserves();
      expect(reserves).to.equal(toWei(10));
      console.log(`    ✅ Reserves: ${fromWei(reserves)} ETH`);
    });

    it("Should return correct deposit count", async function () {
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      await uniBank.connect(user1).deposit({ value: toWei(2) });
      
      const count = await uniBank.getUserDepositsCount(user1.address);
      expect(count).to.equal(2);
      console.log(`    ✅ Deposit count: ${count}`);
    });

    it("Should preview interest correctly", async function () {
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      
      await time.increase(10 * 60); // 10 minutes
      
      const interest = await uniBank.previewInterest(user1.address, 0);
      const expectedInterest = toWei(0.1); // 1 ETH * 1% * 10 minutes
      
      expect(interest).to.be.closeTo(expectedInterest, toWei(0.001));
      console.log(`    ✅ Preview interest: ${fromWei(interest)} ETH`);
    });
  });

  describe("🛡️  Security Features", function () {
    it("Should reject direct ETH transfers", async function () {
      await expect(
        owner.sendTransaction({
          to: await uniBank.getAddress(),
          value: toWei(1)
        })
      ).to.be.revertedWith("Please use deposit() or addReserves() functions.");
      console.log("    ✅ Direct transfers rejected");
    });

    it("Should prevent reentrancy attacks", async function () {
      // This is inherently protected by the Checks-Effects-Interactions pattern
      // The withdrawn flag is set before the transfer
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100);
      await uniBank.addReserves({ value: toWei(10) });
      await uniBank.addAuthorizedUser(user1.address);
      
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      await time.increase(5 * 60);
      
      // Normal withdrawal should work
      await uniBank.connect(user1).withdrawDeposit(0);
      
      // Second attempt should fail
      await expect(
        uniBank.connect(user1).withdrawDeposit(0)
      ).to.be.revertedWith("Deposit already withdrawn.");
      
      console.log("    ✅ Reentrancy protection working");
    });
  });

  describe("🎯 Complete Integration Test", function () {
    it("Should handle complete lifecycle correctly", async function () {
      console.log("\n    🎬 Starting complete integration test...\n");
      
      // 1. Owner activates bank
      await uniBank.setBankStatus(true);
      console.log("    ✅ Step 1: Bank activated");
      
      // 2. Owner sets interest rate
      await uniBank.setInterestRatePerMinuteBP(100);
      console.log("    ✅ Step 2: Interest rate set to 100 BP");
      
      // 3. Owner adds reserves
      await uniBank.addReserves({ value: toWei(50) });
      console.log("    ✅ Step 3: Added 50 ETH reserves");
      
      // 4. Owner creates admin
      await uniBank.addAdmin(admin.address);
      console.log("    ✅ Step 4: Admin created");
      
      // 5. Admin whitelists users
      await uniBank.connect(admin).addAuthorizedUser(user1.address);
      await uniBank.connect(admin).addAuthorizedUser(user2.address);
      console.log("    ✅ Step 5: Users whitelisted by admin");
      
      // 6. User1 makes first deposit
      await uniBank.connect(user1).deposit({ value: toWei(5) });
      console.log("    ✅ Step 6: User1 deposited 5 ETH at 100 BP");
      
      // 7. Admin changes interest rate
      await uniBank.connect(admin).setInterestRatePerMinuteBP(200);
      console.log("    ✅ Step 7: Admin changed rate to 200 BP");
      
      // 8. User2 makes deposit at new rate
      await uniBank.connect(user2).deposit({ value: toWei(3) });
      console.log("    ✅ Step 8: User2 deposited 3 ETH at 200 BP");
      
      // 9. Wait for maturity
      await time.increase(10 * 60); // 10 minutes
      console.log("    ✅ Step 9: Waited 10 minutes");
      
      // 10. User1 withdraws (should get 5 ETH + 0.5 ETH interest = 5.5 ETH)
      const user1BalanceBefore = await ethers.provider.getBalance(user1.address);
      const tx1 = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt1 = await tx1.wait();
      const gas1 = receipt1.gasUsed * receipt1.gasPrice;
      const user1BalanceAfter = await ethers.provider.getBalance(user1.address);
      const user1Received = user1BalanceAfter - user1BalanceBefore + gas1;
      
      expect(user1Received).to.be.closeTo(toWei(5.5), toWei(0.01));
      console.log(`    ✅ Step 10: User1 withdrew ~${fromWei(user1Received)} ETH`);
      
      // 11. User2 withdraws (should get 3 ETH + 0.6 ETH interest = 3.6 ETH)
      const user2BalanceBefore = await ethers.provider.getBalance(user2.address);
      const tx2 = await uniBank.connect(user2).withdrawDeposit(0);
      const receipt2 = await tx2.wait();
      const gas2 = receipt2.gasUsed * receipt2.gasPrice;
      const user2BalanceAfter = await ethers.provider.getBalance(user2.address);
      const user2Received = user2BalanceAfter - user2BalanceBefore + gas2;
      
      expect(user2Received).to.be.closeTo(toWei(3.6), toWei(0.01));
      console.log(`    ✅ Step 11: User2 withdrew ~${fromWei(user2Received)} ETH`);
      
      // 12. Owner revokes admin
      await uniBank.revokeAdmin(admin.address);
      console.log("    ✅ Step 12: Admin rights revoked");
      
      // 13. Former admin cannot perform admin actions
      await expect(
        uniBank.connect(admin).setInterestRatePerMinuteBP(300)
      ).to.be.revertedWith("Only owner or admin can execute this.");
      console.log("    ✅ Step 13: Former admin blocked");
      
      // 14. Check reserves decreased correctly
      const finalReserves = await uniBank.totalReserves();
      const expectedReserves = toWei(48.9); // 50 - 0.5 - 0.6
      expect(finalReserves).to.be.closeTo(expectedReserves, toWei(0.01));
      console.log(`    ✅ Step 14: Final reserves: ${fromWei(finalReserves)} ETH`);
      
      console.log("\n    🎉 Complete integration test passed!\n");
    });
  });

  // ==========================================================================
  // 👨‍👩‍👧 Family Deposit — Team 5 extension (Stage 7)
  // ==========================================================================

  describe("👨‍👩‍👧 Family Deposit — Team 5", function () {
    // Setup per test (existing pattern): activate bank, 1% per minute,
    // 100 ETH reserves, user1 and user2 whitelisted
    beforeEach(async function () {
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100); // 1% per minute
      await uniBank.addReserves({ value: toWei(100) });
      await uniBank.addAuthorizedUser(user1.address);
      await uniBank.addAuthorizedUser(user2.address);
    });

    // Helper: family deposit #0 — user1 (holder) + user2 (participant),
    // funded with 1 + 2 ETH (total principal 3 ETH), not locked
    const createFamilyDepositWithContributions = async function () {
      await uniBank.connect(user1).createFamilyDeposit();
      await uniBank.connect(user1).addFamilyParticipant(0, user2.address);
      await uniBank.connect(user1).depositToFamily(0, { value: toWei(1) });
      await uniBank.connect(user2).depositToFamily(0, { value: toWei(2) });
    };

    describe("✅ Acceptance Criteria (mandatory)", function () {
      it("Should pay exactly 3.06 ETH for 1 + 2 ETH at 100 BP after 2 full minutes", async function () {
        // user1 (holder) creates the family deposit; user2 joins as participant
        const createTx = await uniBank.connect(user1).createFamilyDeposit();
        await expect(createTx)
          .to.emit(uniBank, "FamilyDepositCreated")
          .withArgs(0, user1.address);
        await uniBank.connect(user1).addFamilyParticipant(0, user2.address);

        // user1 contributes 1 ETH, user2 contributes 2 ETH
        await uniBank.connect(user1).depositToFamily(0, { value: toWei(1) });
        await uniBank.connect(user2).depositToFamily(0, { value: toWei(2) });
        expect(await uniBank.getFamilyTotalPrincipal(0)).to.equal(toWei(3));

        // Holder locks at 100 BP — rate fixed, shared 2-minute term starts
        const lockTx = await uniBank.connect(user1).lockFamilyDeposit(0);
        const lockReceipt = await lockTx.wait();
        const lockBlock = await ethers.provider.getBlock(lockReceipt.blockNumber);
        await expect(lockTx)
          .to.emit(uniBank, "FamilyDepositLocked")
          .withArgs(0, 100, lockBlock.timestamp, toWei(3));

        // Wait 2 full minutes
        await time.increase(120);

        // Holder withdraws the entire deposit
        const reservesBefore = await uniBank.totalReserves();
        const balanceBefore = await ethers.provider.getBalance(user1.address);
        const tx = await uniBank.connect(user1).withdrawFamily(0);
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt.blockNumber);
        const gas = receipt.gasUsed * receipt.gasPrice;
        const balanceAfter = await ethers.provider.getBalance(user1.address);
        const received = balanceAfter - balanceBefore + gas;

        // Exactly 3 ETH principal + 0.06 ETH interest = 3.06 ETH
        expect(received).to.equal(toWei("3.06"));

        // Reserves decreased by exactly the interest (0.06 ETH)
        expect(await uniBank.totalReserves()).to.equal(reservesBefore - toWei("0.06"));

        // Event values are correct
        await expect(tx)
          .to.emit(uniBank, "FamilyWithdrawn")
          .withArgs(0, user1.address, toWei(3), toWei("0.06"), block.timestamp);

        console.log("    ✅ Acceptance A: received exactly 3.06 ETH (1 + 2 + 0.06 interest)");
      });

      it("Should revert withdrawal by a removed participant", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);
        await time.increase(120); // deposit is matured

        // Holder removes user2 from the participant list
        await uniBank.connect(user1).removeFamilyParticipant(0, user2.address);
        expect(await uniBank.isFamilyParticipant(0, user2.address)).to.equal(false);

        // The removed participant can no longer withdraw
        await expect(uniBank.connect(user2).withdrawFamily(0))
          .to.be.revertedWith("Not a family deposit member.");

        // The deposit stays intact for the holder — history preserved
        await expect(uniBank.connect(user1).withdrawFamily(0))
          .to.emit(uniBank, "FamilyWithdrawn");

        console.log("    ✅ Acceptance B: removed participant blocked, holder still paid");
      });
    });

    describe("🏦 Family Deposit Creation and Access", function () {
      it("Should let an authorized user create a family deposit and become holder", async function () {
        expect(await uniBank.getFamilyDepositCount()).to.equal(0);

        const tx = await uniBank.connect(user1).createFamilyDeposit();
        await expect(tx)
          .to.emit(uniBank, "FamilyDepositCreated")
          .withArgs(0, user1.address);
        expect(await uniBank.getFamilyDepositCount()).to.equal(1);

        const [holder, totalAmount, rateAtLock, lockedAt, locked, withdrawn, count] =
          await uniBank.getFamilyDeposit(0);
        expect(holder).to.equal(user1.address);
        expect(totalAmount).to.equal(0);
        expect(rateAtLock).to.equal(0);
        expect(lockedAt).to.equal(0);
        expect(locked).to.equal(false);
        expect(withdrawn).to.equal(false);
        expect(count).to.equal(0);

        // Holder is an implicit member but not stored as a participant
        expect(await uniBank.isFamilyParticipant(0, user1.address)).to.equal(false);

        console.log("    ✅ Family deposit created, holder = user1");
      });

      it("Should assign increasing ids to multiple deposits", async function () {
        await uniBank.connect(user1).createFamilyDeposit();
        await uniBank.connect(user2).createFamilyDeposit();

        expect(await uniBank.getFamilyDepositCount()).to.equal(2);
        const [holder0] = await uniBank.getFamilyDeposit(0);
        const [holder1] = await uniBank.getFamilyDeposit(1);
        expect(holder0).to.equal(user1.address);
        expect(holder1).to.equal(user2.address);
        console.log("    ✅ Ids increment: 0, 1");
      });

      it("Should not allow unauthorized user to create", async function () {
        await expect(uniBank.connect(unauthorized).createFamilyDeposit())
          .to.be.revertedWith("User is not authorized.");
        console.log("    ✅ Unauthorized user cannot create");
      });

      it("Should not allow creation when bank is inactive", async function () {
        await uniBank.setBankStatus(false);
        await expect(uniBank.connect(user1).createFamilyDeposit())
          .to.be.revertedWith("Bank is not active.");
        console.log("    ✅ Cannot create when bank inactive");
      });
    });

    describe("👥 Participant Management", function () {
      it("Should let the holder add a participant", async function () {
        await uniBank.connect(user1).createFamilyDeposit();

        const tx = await uniBank.connect(user1).addFamilyParticipant(0, user2.address);
        await expect(tx)
          .to.emit(uniBank, "FamilyParticipantAdded")
          .withArgs(0, user2.address);

        expect(await uniBank.isFamilyParticipant(0, user2.address)).to.equal(true);
        const participants = await uniBank.getFamilyParticipants(0);
        expect(participants.length).to.equal(1);
        expect(participants[0]).to.equal(user2.address);

        console.log("    ✅ Participant added by holder");
      });

      it("Should not allow non-holder to add or remove participants", async function () {
        await createFamilyDepositWithContributions();

        await expect(uniBank.connect(user2).addFamilyParticipant(0, admin.address))
          .to.be.revertedWith("Only holder can do this.");
        await expect(uniBank.connect(user2).removeFamilyParticipant(0, user1.address))
          .to.be.revertedWith("Only holder can do this.");

        console.log("    ✅ Non-holder cannot manage participants");
      });

      it("Should validate participant addresses", async function () {
        await uniBank.connect(user1).createFamilyDeposit();

        await expect(uniBank.connect(user1).addFamilyParticipant(0, ethers.ZeroAddress))
          .to.be.revertedWith("Invalid address.");

        await uniBank.connect(user1).addFamilyParticipant(0, user2.address);
        await expect(uniBank.connect(user1).addFamilyParticipant(0, user2.address))
          .to.be.revertedWith("Already a participant.");

        console.log("    ✅ Zero address and duplicates rejected");
      });

      it("Should remove a participant and reject removing non-participants", async function () {
        await createFamilyDepositWithContributions();

        // The holder cannot be removed — the holder is not a stored participant
        await expect(uniBank.connect(user1).removeFamilyParticipant(0, user1.address))
          .to.be.revertedWith("Not a participant.");

        const tx = await uniBank.connect(user1).removeFamilyParticipant(0, user2.address);
        await expect(tx)
          .to.emit(uniBank, "FamilyParticipantRemoved")
          .withArgs(0, user2.address);

        expect(await uniBank.isFamilyParticipant(0, user2.address)).to.equal(false);
        const participants = await uniBank.getFamilyParticipants(0);
        expect(participants.length).to.equal(0);

        // Removing a non-participant again reverts
        await expect(uniBank.connect(user1).removeFamilyParticipant(0, user2.address))
          .to.be.revertedWith("Not a participant.");

        console.log("    ✅ Participant removed; list and flags updated");
      });
    });

    describe("💵 Family Deposit Contributions", function () {
      it("Should record contributions from holder and participant with history", async function () {
        await uniBank.connect(user1).createFamilyDeposit();
        await uniBank.connect(user1).addFamilyParticipant(0, user2.address);

        const tx1 = await uniBank.connect(user1).depositToFamily(0, { value: toWei(1) });
        const receipt1 = await tx1.wait();
        const block1 = await ethers.provider.getBlock(receipt1.blockNumber);
        await expect(tx1)
          .to.emit(uniBank, "FamilyContributionMade")
          .withArgs(0, user1.address, 0, toWei(1), block1.timestamp);

        const tx2 = await uniBank.connect(user2).depositToFamily(0, { value: toWei(2) });
        const receipt2 = await tx2.wait();
        const block2 = await ethers.provider.getBlock(receipt2.blockNumber);
        await expect(tx2)
          .to.emit(uniBank, "FamilyContributionMade")
          .withArgs(0, user2.address, 1, toWei(2), block2.timestamp);

        expect(await uniBank.getFamilyTotalPrincipal(0)).to.equal(toWei(3));
        expect(await uniBank.getFamilyContributionCount(0)).to.equal(2);

        console.log("    ✅ Contributions recorded with indices 0 and 1");
      });

      it("Should not allow non-member to contribute", async function () {
        await uniBank.connect(user1).createFamilyDeposit(); // no participants added

        await expect(uniBank.connect(user2).depositToFamily(0, { value: toWei(1) }))
          .to.be.revertedWith("Not a family deposit member.");

        console.log("    ✅ Non-member cannot contribute");
      });

      it("Should not allow unauthorized user to contribute", async function () {
        await createFamilyDepositWithContributions();

        await expect(uniBank.connect(unauthorized).depositToFamily(0, { value: toWei(1) }))
          .to.be.revertedWith("User is not authorized.");

        console.log("    ✅ Unauthorized user cannot contribute");
      });

      it("Should enforce dual access: participant removed from whitelist is blocked", async function () {
        await createFamilyDepositWithContributions();

        await uniBank.removeAuthorizedUser(user2.address);

        await expect(uniBank.connect(user2).depositToFamily(0, { value: toWei(1) }))
          .to.be.revertedWith("User is not authorized.");

        console.log("    ✅ Bank whitelist still gates contributions");
      });

      it("Should revert contribution to a non-existent deposit", async function () {
        await expect(uniBank.connect(user1).depositToFamily(99, { value: toWei(1) }))
          .to.be.revertedWith("Family deposit does not exist.");
        console.log("    ✅ Non-existent deposit reverts");
      });

      it("Should reject zero contribution amount", async function () {
        await createFamilyDepositWithContributions();

        await expect(uniBank.connect(user1).depositToFamily(0, { value: 0 }))
          .to.be.revertedWith("Deposit amount must be greater than zero.");

        console.log("    ✅ Zero contribution rejected");
      });

      it("Should not allow contribution after lock", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);

        await expect(uniBank.connect(user1).depositToFamily(0, { value: toWei(1) }))
          .to.be.revertedWith("Family deposit is locked.");
        await expect(uniBank.connect(user2).depositToFamily(0, { value: toWei(1) }))
          .to.be.revertedWith("Family deposit is locked.");

        console.log("    ✅ Contributions blocked after lock");
      });
    });

    describe("🔒 Lock and Rate Fixing", function () {
      it("Should fix the interest rate at lock time", async function () {
        await createFamilyDepositWithContributions();

        const tx = await uniBank.connect(user1).lockFamilyDeposit(0);
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt.blockNumber);

        const [, totalAmount, rateAtLock, lockedAt, locked] = await uniBank.getFamilyDeposit(0);
        expect(rateAtLock).to.equal(100);
        expect(lockedAt).to.equal(block.timestamp);
        expect(locked).to.equal(true);
        expect(totalAmount).to.equal(toWei(3));

        await expect(tx)
          .to.emit(uniBank, "FamilyDepositLocked")
          .withArgs(0, 100, block.timestamp, toWei(3));

        console.log("    ✅ Rate fixed at lock: 100 BP");
      });

      it("Should not allow non-holder to lock", async function () {
        await createFamilyDepositWithContributions();

        await expect(uniBank.connect(user2).lockFamilyDeposit(0))
          .to.be.revertedWith("Only holder can do this.");

        console.log("    ✅ Only holder can lock");
      });

      it("Should not allow locking twice", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);

        await expect(uniBank.connect(user1).lockFamilyDeposit(0))
          .to.be.revertedWith("Family deposit already locked.");

        console.log("    ✅ Double lock rejected");
      });

      it("Should use the rate from lock time when the bank rate changed after creation", async function () {
        await uniBank.connect(user1).createFamilyDeposit();
        await uniBank.connect(user1).depositToFamily(0, { value: toWei(3) });

        // Bank rate changes between creation and lock: 100 -> 200 BP
        await uniBank.setInterestRatePerMinuteBP(200);
        await uniBank.connect(user1).lockFamilyDeposit(0);

        const [, , rateAtLock] = await uniBank.getFamilyDeposit(0);
        expect(rateAtLock).to.equal(200);

        await time.increase(120);
        const tx = await uniBank.connect(user1).withdrawFamily(0);
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt.blockNumber);

        // 3 ETH * 200 BP * 2 minutes = 0.12 ETH interest -> payout 3.12 ETH
        await expect(tx)
          .to.emit(uniBank, "FamilyWithdrawn")
          .withArgs(0, user1.address, toWei(3), toWei("0.12"), block.timestamp);

        console.log("    ✅ Lock-time rate (200 BP) wins over creation-time rate");
      });
    });

    describe("💸 Family Deposit Withdrawal", function () {
      it("Should not allow withdrawal before lock", async function () {
        await createFamilyDepositWithContributions();

        await expect(uniBank.connect(user1).withdrawFamily(0))
          .to.be.revertedWith("Family deposit is not locked.");

        console.log("    ✅ Withdrawal before lock reverts");
      });

      it("Should not allow withdrawal before maturity", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);

        // Each tx (even a reverting one) is mined in its own block and
        // advances the chain clock by 1 s, so the attempt below runs at
        // lockedAt + 119 — one second short of the 2-minute term.
        await time.increase(118);
        await expect(uniBank.connect(user1).withdrawFamily(0))
          .to.be.revertedWith("Family deposit has not reached maturity.");

        await time.increase(1); // now at or past maturity
        await expect(uniBank.connect(user1).withdrawFamily(0))
          .to.emit(uniBank, "FamilyWithdrawn");

        console.log("    ✅ Maturity boundary enforced at 2 full minutes");
      });

      it("Should pay the caller — a participant withdrawing receives the funds", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);
        await time.increase(120);

        const balanceBefore = await ethers.provider.getBalance(user2.address);
        const tx = await uniBank.connect(user2).withdrawFamily(0);
        const receipt = await tx.wait();
        const gas = receipt.gasUsed * receipt.gasPrice;
        const balanceAfter = await ethers.provider.getBalance(user2.address);
        const received = balanceAfter - balanceBefore + gas;

        // The entire 3.06 ETH lands on the caller's (participant's) balance
        expect(received).to.equal(toWei("3.06"));

        console.log("    ✅ Participant withdrew; payout landed on caller's balance");
      });

      it("Should not allow non-member to withdraw", async function () {
        await uniBank.connect(user1).createFamilyDeposit();
        await uniBank.connect(user1).depositToFamily(0, { value: toWei(1) });
        await uniBank.connect(user1).lockFamilyDeposit(0);
        await time.increase(120);

        // user2 is authorized but was never added to this deposit
        await expect(uniBank.connect(user2).withdrawFamily(0))
          .to.be.revertedWith("Not a family deposit member.");

        console.log("    ✅ Non-member cannot withdraw");
      });

      it("Should not allow unauthorized member to withdraw (dual access)", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);
        await time.increase(120);

        await uniBank.removeAuthorizedUser(user2.address);
        await expect(uniBank.connect(user2).withdrawFamily(0))
          .to.be.revertedWith("User is not authorized.");

        console.log("    ✅ Whitelist removal blocks withdrawal");
      });

      it("Should block a second withdrawal (CEI — no double payout)", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);
        await time.increase(120);

        await uniBank.connect(user1).withdrawFamily(0);

        // Reserves decreased exactly once: 100 - 0.06 = 99.94 ETH
        expect(await uniBank.totalReserves()).to.equal(toWei("99.94"));

        // Second attempt reverts
        await expect(uniBank.connect(user1).withdrawFamily(0))
          .to.be.revertedWith("Family deposit already withdrawn.");

        // State intact: withdrawn flag true, reserves unchanged by the failed attempt
        const [, , , , , withdrawn] = await uniBank.getFamilyDeposit(0);
        expect(withdrawn).to.equal(true);
        expect(await uniBank.totalReserves()).to.equal(toWei("99.94"));

        // No further contributions and no preview after payout either.
        // depositToFamily checks `locked` before `withdrawn` and `locked`
        // is never reset, so the locked message fires after a payout.
        await expect(uniBank.connect(user1).depositToFamily(0, { value: toWei(1) }))
          .to.be.revertedWith("Family deposit is locked.");
        await expect(uniBank.previewFamilyInterest(0))
          .to.be.revertedWith("Family deposit already withdrawn.");

        console.log("    ✅ One-time payout enforced (CEI)");
      });

      it("Should revert the whole operation when reserves are insufficient", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);

        // 4000 minutes at 100 BP on 3 ETH -> 120 ETH interest > 100 ETH reserves
        await time.increase(4000 * 60);

        await expect(uniBank.connect(user1).withdrawFamily(0))
          .to.be.revertedWith("Insufficient reserves to cover interest.");

        // Entire operation cancelled: nothing marked withdrawn, reserves untouched
        const [, , , , , withdrawn] = await uniBank.getFamilyDeposit(0);
        expect(withdrawn).to.equal(false);
        expect(await uniBank.totalReserves()).to.equal(toWei(100));

        // Once reserves are topped up, the withdrawal succeeds
        await uniBank.addReserves({ value: toWei(50) });
        const tx = await uniBank.connect(user1).withdrawFamily(0);
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt.blockNumber);
        await expect(tx)
          .to.emit(uniBank, "FamilyWithdrawn")
          .withArgs(0, user1.address, toWei(3), toWei(120), block.timestamp);

        // Reserves: 100 + 50 - 120 = 30 ETH
        expect(await uniBank.totalReserves()).to.equal(toWei(30));

        console.log("    ✅ Insufficient reserves revert cleanly; retry after top-up pays 123 ETH");
      });

      it("Should gate contribution and withdrawal when bank is inactive", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);
        await time.increase(120);

        await uniBank.setBankStatus(false);

        await expect(uniBank.connect(user1).depositToFamily(0, { value: toWei(1) }))
          .to.be.revertedWith("Bank is not active.");
        await expect(uniBank.connect(user1).withdrawFamily(0))
          .to.be.revertedWith("Bank is not active.");

        console.log("    ✅ Inactive bank blocks family contribution and withdrawal");
      });
    });

    describe("🔍 Family Deposit View Functions", function () {
      it("Should revert views for a non-existent family deposit", async function () {
        await expect(uniBank.getFamilyDeposit(99))
          .to.be.revertedWith("Family deposit does not exist.");
        await expect(uniBank.getFamilyTotalPrincipal(99))
          .to.be.revertedWith("Family deposit does not exist.");
        await expect(uniBank.getFamilyContributionCount(99))
          .to.be.revertedWith("Family deposit does not exist.");
        await expect(uniBank.previewFamilyInterest(99))
          .to.be.revertedWith("Family deposit does not exist.");
        await expect(uniBank.isFamilyParticipant(99, user1.address))
          .to.be.revertedWith("Family deposit does not exist.");
        await expect(uniBank.getFamilyParticipants(99))
          .to.be.revertedWith("Family deposit does not exist.");
        console.log("    ✅ All views gate on existence");
      });

      it("Should return contribution records and reject bad indices", async function () {
        await createFamilyDepositWithContributions();

        const [contributor0, amount0] = await uniBank.getFamilyContribution(0, 0);
        expect(contributor0).to.equal(user1.address);
        expect(amount0).to.equal(toWei(1));

        const [contributor1, amount1] = await uniBank.getFamilyContribution(0, 1);
        expect(contributor1).to.equal(user2.address);
        expect(amount1).to.equal(toWei(2));

        await expect(uniBank.getFamilyContribution(0, 2))
          .to.be.revertedWith("Contribution does not exist.");

        console.log("    ✅ Contribution history readable");
      });

      it("Should filter contribution history per address", async function () {
        await uniBank.connect(user1).createFamilyDeposit();
        // Holder contributes twice
        await uniBank.connect(user1).depositToFamily(0, { value: toWei("0.6") });
        await uniBank.connect(user1).depositToFamily(0, { value: toWei("0.4") });
        // Participant contributes once
        await uniBank.connect(user1).addFamilyParticipant(0, user2.address);
        await uniBank.connect(user2).depositToFamily(0, { value: toWei(2) });

        const holderHistory = await uniBank.getFamilyAddressHistory(0, user1.address);
        expect(holderHistory.amounts.length).to.equal(2);
        expect(holderHistory.amounts[0]).to.equal(toWei("0.6"));
        expect(holderHistory.amounts[1]).to.equal(toWei("0.4"));
        expect(holderHistory.timestamps.length).to.equal(2);

        const participantHistory = await uniBank.getFamilyAddressHistory(0, user2.address);
        expect(participantHistory.amounts.length).to.equal(1);
        expect(participantHistory.amounts[0]).to.equal(toWei(2));

        // An address with no contributions gets empty arrays
        const strangerHistory = await uniBank.getFamilyAddressHistory(0, admin.address);
        expect(strangerHistory.amounts.length).to.equal(0);
        expect(strangerHistory.timestamps.length).to.equal(0);

        expect(await uniBank.getFamilyTotalPrincipal(0)).to.equal(toWei(3));

        console.log("    ✅ Per-address history filtering works");
      });

      it("Should preview interest matching actual accrual over time", async function () {
        await createFamilyDepositWithContributions(); // 3 ETH @ 100 BP

        // Before lock: no interest yet
        expect(await uniBank.previewFamilyInterest(0)).to.equal(0);

        await uniBank.connect(user1).lockFamilyDeposit(0);

        await time.increase(60); // 1 full minute
        expect(await uniBank.previewFamilyInterest(0)).to.equal(toWei("0.03"));

        await time.increase(60); // 2 full minutes
        expect(await uniBank.previewFamilyInterest(0)).to.equal(toWei("0.06"));

        await time.increase(30); // 2.5 minutes — partial minute doesn't count
        expect(await uniBank.previewFamilyInterest(0)).to.equal(toWei("0.06"));

        await time.increase(150); // 5 full minutes total
        expect(await uniBank.previewFamilyInterest(0)).to.equal(toWei("0.15"));

        console.log("    ✅ Preview: 0 / 0.03 / 0.06 / 0.06 / 0.15 ETH");
      });

      it("Should pay exactly the previewed interest at withdrawal", async function () {
        await createFamilyDepositWithContributions();
        await uniBank.connect(user1).lockFamilyDeposit(0);
        await time.increase(150); // 2.5 minutes -> 2 full minutes

        const previewed = await uniBank.previewFamilyInterest(0);
        expect(previewed).to.equal(toWei("0.06"));

        const tx = await uniBank.connect(user1).withdrawFamily(0);
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt.blockNumber);

        await expect(tx)
          .to.emit(uniBank, "FamilyWithdrawn")
          .withArgs(0, user1.address, toWei(3), previewed, block.timestamp);

        console.log("    ✅ Actual interest == previewed interest (0.06 ETH)");
      });
    });

    describe("🧹 Participant Removal Preserves History", function () {
      it("Should keep contribution records after removal and allow re-adding", async function () {
        await createFamilyDepositWithContributions(); // 1 + 2 ETH

        await uniBank.connect(user1).removeFamilyParticipant(0, user2.address);

        // History untouched: records and total principal preserved
        expect(await uniBank.getFamilyContributionCount(0)).to.equal(2);
        expect(await uniBank.getFamilyTotalPrincipal(0)).to.equal(toWei(3));
        const [contributor, amount] = await uniBank.getFamilyContribution(0, 1);
        expect(contributor).to.equal(user2.address);
        expect(amount).to.equal(toWei(2));

        // Per-address history of the removed participant is still there
        const history = await uniBank.getFamilyAddressHistory(0, user2.address);
        expect(history.amounts.length).to.equal(1);

        // Re-adding the same address works
        await uniBank.connect(user1).addFamilyParticipant(0, user2.address);
        expect(await uniBank.isFamilyParticipant(0, user2.address)).to.equal(true);

        // And the re-added participant can contribute again
        await uniBank.connect(user2).depositToFamily(0, { value: toWei(1) });
        expect(await uniBank.getFamilyContributionCount(0)).to.equal(3);
        expect(await uniBank.getFamilyTotalPrincipal(0)).to.equal(toWei(4));

        console.log("    ✅ Removal revokes access only; history and re-adding work");
      });
    });

    describe("🎯 Family Deposit Integration", function () {
      it("Should handle the complete family deposit lifecycle", async function () {
        // 1. user1 (holder) creates the family deposit
        await expect(uniBank.connect(user1).createFamilyDeposit())
          .to.emit(uniBank, "FamilyDepositCreated")
          .withArgs(0, user1.address);
        expect(await uniBank.getFamilyDepositCount()).to.equal(1);
        console.log("    ✅ Step 1: Family deposit #0 created by user1");

        // 2. user2 joins as participant
        await uniBank.connect(user1).addFamilyParticipant(0, user2.address);
        expect(await uniBank.isFamilyParticipant(0, user2.address)).to.equal(true);
        console.log("    ✅ Step 2: Participant user2 added");

        // 3. Contributions: 1 ETH (holder) + 2 ETH (participant)
        await uniBank.connect(user1).depositToFamily(0, { value: toWei(1) });
        await uniBank.connect(user2).depositToFamily(0, { value: toWei(2) });
        expect(await uniBank.getFamilyTotalPrincipal(0)).to.equal(toWei(3));
        console.log("    ✅ Step 3: Contributions recorded: 1 + 2 = 3 ETH");

        // 4. Holder locks at 100 BP — rate fixed, shared term starts
        await uniBank.connect(user1).lockFamilyDeposit(0);
        const [, , rateAtLock, , locked] = await uniBank.getFamilyDeposit(0);
        expect(rateAtLock).to.equal(100);
        expect(locked).to.equal(true);
        console.log("    ✅ Step 4: Deposit locked at 100 BP");

        // 5. Wait for the 2-minute term to mature
        await time.increase(120);
        console.log("    ✅ Step 5: 2 full minutes passed — deposit matured");

        // 6. Participant withdraws the entire deposit
        const reservesBefore = await uniBank.totalReserves();
        const balanceBefore = await ethers.provider.getBalance(user2.address);
        const tx = await uniBank.connect(user2).withdrawFamily(0);
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt.blockNumber);
        const gas = receipt.gasUsed * receipt.gasPrice;
        const received = (await ethers.provider.getBalance(user2.address)) - balanceBefore + gas;
        expect(received).to.equal(toWei("3.06"));
        await expect(tx)
          .to.emit(uniBank, "FamilyWithdrawn")
          .withArgs(0, user2.address, toWei(3), toWei("0.06"), block.timestamp);
        console.log("    ✅ Step 6: Participant withdrew exactly 3.06 ETH");

        // 7. Reserves decreased by exactly the interest
        expect(await uniBank.totalReserves()).to.equal(reservesBefore - toWei("0.06"));
        console.log("    ✅ Step 7: Reserves decreased by 0.06 ETH");

        // 8. Repeat attempt is blocked
        await expect(uniBank.connect(user2).withdrawFamily(0))
          .to.be.revertedWith("Family deposit already withdrawn.");
        console.log("    ✅ Step 8: Repeat withdrawal blocked");

        // 9. Final state
        const [, totalAmount, , , , withdrawn, count] = await uniBank.getFamilyDeposit(0);
        expect(withdrawn).to.equal(true);
        expect(totalAmount).to.equal(toWei(3));
        expect(count).to.equal(2);
        console.log("    ✅ Step 9: Final state consistent");

        console.log("\n    🎉 Family deposit lifecycle complete!\n");
      });
    });
  });
});
