# UniBank: Family Deposit (Team 5)

UniBank is a learning bank contract. Authorized users deposit ETH, wait at least 2 minutes and withdraw it with interest, which is paid from a reserve funded by the owner.

## Team members
- Georgi Chaparov, GeorgeChaparov
- Yordan Yordanov, thr33bricks
- Filip Penev

Our extension is the **family deposit**: several people put ETH into one shared deposit, and it is paid out once, in full, with interest.

## Roles

| Role | Rights |
|---|---|
| Owner | Deploys the contract, turns the bank on and off, adds reserves, adds and removes admins, and has all admin rights |
| Admin | Sets the interest rate, authorizes and removes users |
| Authorized user | Makes personal deposits and can create or join family deposits |
| Holder | The authorized user who created a family deposit. Manages its participants, their withdrawal permission and locks it |
| Participant | Added by the holder. Can contribute before the lock and, if permitted, withdraw |

The owner and admins must also be authorized with `addAuthorizedUser` before they can deposit.

## How a family deposit works

1. The holder calls `createFamilyDeposit()`. Ids start at 0.
2. The holder adds participants. A new participant can withdraw by default.
3. The holder and participants call `depositToFamily(id)` with ETH. Each contribution is stored with address, amount and time.
4. The holder calls `lockFamilyDeposit(id)`. The current rate is fixed, the 2-minute term starts and no more contributions are accepted.
5. After the term, the holder or a permitted participant calls `withdrawFamily(id)`. The whole sum plus interest goes to the caller, once.

Interest = `total × rate / 10000 × full minutes since the lock`. It keeps growing after maturity until withdrawal.

Good to know:
- There is no refund before the lock. If the holder never locks, the money stays in the contract.
- A permitted participant receives the whole sum, including other people's contributions.
- Removing a participant ends their access. Their history and contribution stay in the deposit.
- The holder cannot be added as a participant, and participants cannot be changed after withdrawal.
- Users must still be authorized to contribute or withdraw, and the bank must be active.

## Setup in Remix

1. Open [Remix](https://remix.ethereum.org/), create `UniBank.sol` and paste the contract.
2. Compile with Solidity **0.8.26**.
3. Select **Remix VM (Prague)**.
4. Pick four accounts: **A** (owner), **B** (admin), **C** (holder), **D** (participant).
5. Prepare the bank. After step 2, set **Value** back to 0.

| # | Account | Call | Value |
|---|---|---|---|
| 1 | A | Deploy, then `setBankStatus(true)` | 0 |
| 2 | A | `addReserves()` | 10 ETH |
| 3 | A | `addAdmin(B)` | 0 |
| 4 | B | `addAuthorizedUser(C)` and `addAuthorizedUser(D)` | 0 |
| 5 | B | `setInterestRatePerMinuteBP(100)` | 0 |

## Demonstration scenario

| # | Account | Call | Value | Expected result |
|---|---|---|---|---|
| 1 | C | `createFamilyDeposit()` | 0 | Event `FamilyDepositCreated`, id 0 |
| 2 | C | `addFamilyParticipant(0, D)` | 0 | Event `FamilyParticipantAdded` |
| 3 | C | `depositToFamily(0)` | 1 ETH | Event `FamilyContributionMade`, index 0 |
| 4 | D | `depositToFamily(0)` | 2 ETH | Event `FamilyContributionMade`, index 1 |
| 5 | C | `getFamilyTotalPrincipal(0)` | 0 | `3000000000000000000` (3 ETH) |
| 6 | C | `getFamilyAddressHistory(0, C)` | 0 | One contribution of 1 ETH and its time |
| 7 | C | `lockFamilyDeposit(0)` | 0 | Event `FamilyDepositLocked`, rate 100 |
| 8 | C | `removeFamilyParticipant(0, D)` | 0 | Event `FamilyParticipantRemoved` |
| 9 | | Wait 2 minutes | | |
| 10 | D | `withdrawFamily(0)` | 0 | **Refused:** `Not a family deposit member.` |
| 11 | C | `withdrawFamily(0)` | 0 | **Success:** `FamilyWithdrawn`, principal 3 ETH, interest 0.06 ETH |
| 12 | C | `withdrawFamily(0)` | 0 | **Refused:** `Family deposit already withdrawn.` |

Run step 11 between 2 and 3 minutes after step 7. After 3 full minutes the interest is 0.09 ETH.

## Key transactions

**1. Successful withdrawal (step 11).** C receives 3.06 ETH (before gas). `getReserves()` drops from 10 ETH to `9940000000000000000` (9.94 ETH).

**2. Refused: removed participant (step 10).** D contributed 2 ETH but was removed, so D cannot withdraw. The history still shows D's contribution.

**3. Refused: second withdrawal (step 12).** The deposit is marked as withdrawn before the ETH is sent, so it cannot be paid twice.

If the reserve is smaller than the interest, the withdrawal is refused with `Insufficient reserves to cover interest.` and nothing changes.

## Personal deposits (base behavior, unchanged)

| Call | Result |
|---|---|
| `deposit()` with ETH | New record with its own index and the current rate |
| `previewInterest(user, index)` | Interest earned so far |
| `withdrawDeposit(index)` | Allowed after 2 minutes, pays principal plus interest once |

A later rate change does not affect existing deposits.

## Family deposit functions

| Who | Functions |
|---|---|
| Authorized user | `createFamilyDeposit` |
| Holder | `addFamilyParticipant`, `removeFamilyParticipant`, `setFamilyWithdrawalPermission`, `lockFamilyDeposit` |
| Holder or participant | `depositToFamily`, `withdrawFamily` |
| Anyone (read only) | `getFamilyDepositCount`, `getFamilyDeposit`, `getFamilyTotalPrincipal`, `getFamilyContributionCount`, `getFamilyContribution`, `getFamilyAddressHistory`, `previewFamilyInterest`, `isFamilyParticipant`, `canFamilyParticipantWithdraw`, `getFamilyParticipants` |

## Automated tests (optional)

```bash
npm install
npx hardhat test
```

The extension does not change any base rule, so no expectations in the original tests were changed. We added tests for the family deposit.
