// SPDX-License-Identifier: MIT
// Further information: https://eips.ethereum.org/EIPS/eip-2770
pragma solidity ^0.8.26;

/**
 * @title UniBank
 * @notice A simple bank contract for students to learn about deposits, withdrawals, 
 * interest rates, role-based access control, and reserve management.
 */
contract UniBank {
    
    // ============================================
    // STATE VARIABLES
    // ============================================
    
    // Owner of the contract (set to deployer in constructor)
    address public owner;
    
    // Flag indicating whether the bank is active or not
    bool public active;
    
    // Deposit lock period in minutes (constant: 2 minutes)
    uint256 public constant DEPOSIT_LOCK_MINUTES = 2;
    
    // Current interest rate per minute in basis points (100 BP = 1%)
    // This applies only to NEW deposits
    uint256 public interestRatePerMinuteBP;
    
    // Total reserves available to pay interest
    // This is separate accounting from user deposits
    uint256 public totalReserves;
    
    // Mapping of administrator addresses
    mapping(address => bool) public admins;
    
    // Mapping of authorized users who can deposit and withdraw
    mapping(address => bool) public authorizedUsers;
    
    // Deposit history for each user (each user can have multiple deposits)
    mapping(address => DepositHistory[]) private deposits;

    // Family deposit records
    mapping(uint256 => FamilyDeposit) private familyDeposits;

    // ID assigned to the next family deposit
    uint256 public nextFamilyDepositId;
    
    /**
     * @notice Structure to hold information about each deposit
     */
    struct DepositHistory {
        uint256 amount;                    // Principal amount deposited
        uint256 depositTimestamp;          // When the deposit was made
        uint256 interestRateBPAtDeposit;   // Interest rate snapshot at deposit time
        uint256 maturityPeriodMinutes;     // Lock period in minutes before withdrawal allowed
        bool withdrawn;                    // Flag to prevent double withdrawals
    }

    // ============================================
    // FAMILY DEPOSIT STRUCTURES
    // ============================================

    struct Contribution {
        address contributor;
        uint256 amount;
        uint256 timestamp;
    }

    struct FamilyDeposit {
        address holder;
        uint256 totalAmount;
        uint256 lockedTimestamp;
        uint256 interestRateBPAtLock;
        bool locked;
        bool withdrawn;
        address[] participants;
        mapping(address => bool) isParticipant;
        mapping(address => bool) canWithdraw;
        Contribution[] contributions;
    }
    
    // ============================================
    // EVENTS
    // ============================================
    
    event BankActivated();
    event BankDeactivated();
    event ReserveAdded(address indexed from, uint256 amount, uint256 newTotalReserves);
    event InterestRateChanged(address indexed by, uint256 oldRateBP, uint256 newRateBP);
    event AdminAdded(address indexed account);
    event AdminRevoked(address indexed account);
    event UserWhitelisted(address indexed account);
    event UserRemoved(address indexed account);
    event DepositMade(address indexed account, uint256 indexed depositIndex, uint256 amount, uint256 rateBP, uint256 timestamp);
    event WithdrawalMade(address indexed account, uint256 indexed depositIndex, uint256 principal, uint256 interest, uint256 timestamp);

    // Family deposit events
    event FamilyDepositCreated(uint256 indexed id, address indexed holder);
    event FamilyParticipantAdded(uint256 indexed id, address indexed account);
    event FamilyParticipantRemoved(uint256 indexed id, address indexed account);
    event FamilyWithdrawalPermissionChanged(uint256 indexed id, address indexed account, bool allowed);
    event FamilyContributionMade(uint256 indexed id, address indexed contributor, uint256 contributionIndex, uint256 amount, uint256 timestamp);
    event FamilyDepositLocked(uint256 indexed id, uint256 rateBP, uint256 lockedAt, uint256 totalAmount);
    event FamilyWithdrawn(uint256 indexed id, address indexed to, uint256 principal, uint256 interest, uint256 timestamp);
    
    // ============================================
    // MODIFIERS
    // ============================================
    
    /**
     * @notice Restricts function access to the contract owner only
     */
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can execute this.");
        _;
    }
    
    /**
     * @notice Restricts function access to administrators only
     */
    modifier onlyAdmin() {
        require(admins[msg.sender], "Only admin can execute this.");
        _;
    }
    
    /**
     * @notice Restricts function access to owner or administrators
     */
    modifier onlyOwnerOrAdmin() {
        require(msg.sender == owner || admins[msg.sender], "Only owner or admin can execute this.");
        _;
    }
    
    /**
     * @notice Restricts function access to authorized users only
     */
    modifier onlyAuthorizedUser() {
        require(authorizedUsers[msg.sender], "User is not authorized.");
        _;
    }
    
    /**
     * @notice Ensures the bank is active
     */
    modifier onlyIfBankActive() {
        require(active, "Bank is not active.");
        _;
    }
    
    /**
     * @notice Restricts function access to the holder of a family deposit
     * @param id The family deposit id
     */
    modifier onlyHolder(uint256 id) {
        require(msg.sender == familyDeposits[id].holder, "Only holder can do this.");
        _;
    }
    
    // ============================================
    // CONSTRUCTOR
    // ============================================
    
    /**
     * @notice Constructor sets the deployer as owner and bank to inactive
     */
    constructor() {
        owner = msg.sender;
        active = false;
        interestRatePerMinuteBP = 0; // Initially 0%, owner must set it
    }
    
    // ============================================
    // OWNER FUNCTIONS
    // ============================================
    
    /**
     * @notice Activate or deactivate the bank
     * @param _bankStatus True to activate, false to deactivate
     */
    function setBankStatus(bool _bankStatus) external onlyOwner {
        active = _bankStatus;
        if (_bankStatus) {
            emit BankActivated();
        } else {
            emit BankDeactivated();
        }
    }
    
    /**
     * @notice Add reserves to cover interest expenses
     * @dev Owner sends ETH which is tracked separately from deposits
     */
    function addReserves() external payable onlyOwner {
        require(msg.value > 0, "Reserve amount must be greater than zero.");
        totalReserves += msg.value;
        emit ReserveAdded(msg.sender, msg.value, totalReserves);
    }
    
    /**
     * @notice Add an administrator who can manage users and interest rates
     * @param account Address to grant admin rights
     */
    function addAdmin(address account) external onlyOwner {
        require(account != address(0), "Invalid address.");
        require(!admins[account], "Already an admin.");
        admins[account] = true;
        emit AdminAdded(account);
    }
    
    /**
     * @notice Revoke administrator rights from an account
     * @param account Address to revoke admin rights from
     */
    function revokeAdmin(address account) external onlyOwner {
        require(admins[account], "Not an admin.");
        admins[account] = false;
        emit AdminRevoked(account);
    }
    
    // ============================================
    // OWNER OR ADMIN FUNCTIONS
    // ============================================
    
    /**
     * @notice Set the interest rate per minute for NEW deposits
     * @param newRateBP New interest rate in basis points (100 BP = 1%)
     * @dev Only affects new deposits; existing deposits keep their original rate
     */
    function setInterestRatePerMinuteBP(uint256 newRateBP) external onlyOwnerOrAdmin {
        uint256 oldRate = interestRatePerMinuteBP;
        interestRatePerMinuteBP = newRateBP;
        emit InterestRateChanged(msg.sender, oldRate, newRateBP);
    }
    
    /**
     * @notice Add a user to the authorized users list
     * @param account Address to authorize
     */
    function addAuthorizedUser(address account) external onlyOwnerOrAdmin {
        require(account != address(0), "Invalid address.");
        require(!authorizedUsers[account], "User already authorized.");
        authorizedUsers[account] = true;
        emit UserWhitelisted(account);
    }
    
    /**
     * @notice Remove a user from the authorized users list
     * @param account Address to remove
     */
    function removeAuthorizedUser(address account) external onlyOwnerOrAdmin {
        require(authorizedUsers[account], "User not authorized.");
        authorizedUsers[account] = false;
        emit UserRemoved(account);
    }
    
    // ============================================
    // USER FUNCTIONS
    // ============================================
    
    /**
     * @notice Deposit ETH into the bank
     * @dev User must be authorized and bank must be active
     * Interest rate is captured at the time of deposit
     */
    function deposit() external payable onlyIfBankActive onlyAuthorizedUser {
        require(msg.value > 0, "Deposit amount must be greater than zero.");
        
        // Create new deposit record with current interest rate snapshot
        DepositHistory memory newDeposit = DepositHistory({
            amount: msg.value,
            depositTimestamp: block.timestamp,
            interestRateBPAtDeposit: interestRatePerMinuteBP,
            maturityPeriodMinutes: DEPOSIT_LOCK_MINUTES,
            withdrawn: false
        });
        
        deposits[msg.sender].push(newDeposit);
        uint256 depositIndex = deposits[msg.sender].length - 1;
        
        emit DepositMade(msg.sender, depositIndex, msg.value, interestRatePerMinuteBP, block.timestamp);
    }
    
    /**
     * @notice Withdraw a specific deposit with interest
     * @param depositIndex Index of the deposit to withdraw
     * @dev Calculates interest based on elapsed time and rate at deposit time
     */
    function withdrawDeposit(uint256 depositIndex) external onlyIfBankActive onlyAuthorizedUser {
        require(depositIndex < deposits[msg.sender].length, "Deposit does not exist.");
        
        DepositHistory storage userDeposit = deposits[msg.sender][depositIndex];
        require(!userDeposit.withdrawn, "Deposit already withdrawn.");
        
        // Check if deposit has matured using the stored maturity period
        uint256 maturityTime = userDeposit.depositTimestamp + (userDeposit.maturityPeriodMinutes * 60);
        require(block.timestamp >= maturityTime, "Your deposit has not reached maturity.");
        
        // Calculate elapsed time in whole minutes
        uint256 elapsedMinutes = (block.timestamp - userDeposit.depositTimestamp) / 60;
        
        // Calculate interest using the rate stored at deposit time
        uint256 interest = calculateInterest(
            userDeposit.amount, 
            userDeposit.interestRateBPAtDeposit, 
            elapsedMinutes
        );
        
        // Check reserves are sufficient to cover interest
        require(totalReserves >= interest, "Insufficient reserves to cover interest.");
        
        uint256 principal = userDeposit.amount;
        uint256 totalPayout = principal + interest;
        
        // Check contract has sufficient balance
        require(address(this).balance >= totalPayout, "Insufficient contract balance.");
        
        // Effects: Mark as withdrawn and update reserves BEFORE transfer
        userDeposit.withdrawn = true;
        totalReserves -= interest;
        
        // Interaction: Transfer funds
        (bool success, ) = payable(msg.sender).call{value: totalPayout}("");
        require(success, "Transfer failed.");
        
        emit WithdrawalMade(msg.sender, depositIndex, principal, interest, block.timestamp);
    }
    
    // ============================================
    // FAMILY DEPOSIT FUNCTIONS
    // ============================================

    /**
     * @notice Create a new family (joint) deposit
     * @dev Any bank-authorized user can create one and becomes its holder.
     * The holder is implicitly a member and is not stored as a participant.
     */
    function createFamilyDeposit() external onlyIfBankActive onlyAuthorizedUser {
        uint256 id = nextFamilyDepositId++;
        FamilyDeposit storage fd = familyDeposits[id];
        fd.holder = msg.sender;
        emit FamilyDepositCreated(id, msg.sender);
    }

    /**
     * @notice Add a participant to a family deposit
     * @param id The family deposit id
     * @param account Address to add as participant
     * @dev Only the holder can add participants. A participant gains
     * contribution rights and is granted withdrawal permission by default.
     * The holder can change withdrawal permission independently later.
     */
    function addFamilyParticipant(uint256 id, address account) external onlyHolder(id) {
        require(account != address(0), "Invalid address.");
        FamilyDeposit storage fd = familyDeposits[id];
        require(!fd.isParticipant[account], "Already a participant.");
        require(account != fd.holder, "Holder is already a member.");
        require(!fd.withdrawn, "Family deposit already withdrawn.");
        fd.isParticipant[account] = true;
        fd.canWithdraw[account] = true;
        fd.participants.push(account);
        emit FamilyParticipantAdded(id, account);
    }

    /**
     * @notice Set or revoke a participant's permission to withdraw
     * @param id The family deposit id
     * @param account Participant whose withdrawal permission is being changed
     * @param allowed True to allow withdrawal, false to revoke it
     * @dev This does not affect the participant's ability to contribute.
     *      Only the holder can change this permission.
     */
    function setFamilyWithdrawalPermission(
        uint256 id,
        address account,
        bool allowed
    ) external onlyHolder(id) {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];

        require(!fd.withdrawn, "Family deposit already withdrawn.");
        require(fd.isParticipant[account], "Not a participant.");

        fd.canWithdraw[account] = allowed;
        emit FamilyWithdrawalPermissionChanged(id, account, allowed);
    }

    /**
     * @notice Remove a participant from a family deposit
     * @param id The family deposit id
     * @param account Address to remove
     * @dev Only the holder can remove participants. Removal revokes access
     * only: contribution records and totalAmount are preserved, and the
     * address can be added again later.
     */
    function removeFamilyParticipant(uint256 id, address account) external onlyHolder(id) {
        FamilyDeposit storage fd = familyDeposits[id];
        require(fd.isParticipant[account], "Not a participant.");
        require(!fd.withdrawn, "Family deposit already withdrawn.");
        fd.isParticipant[account] = false;
        fd.canWithdraw[account] = false;
        // Remove the address from the participant list (swap-and-pop);
        // contribution history stays untouched
        address[] storage list = fd.participants;
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i] == account) {
                list[i] = list[list.length - 1];
                list.pop();
                break;
            }
        }
        emit FamilyParticipantRemoved(id, account);
    }

    /**
     * @notice Contribute ETH to a family deposit
     * @param id The family deposit id
     * @dev The caller must be the holder or a participant of the deposit
     * (the holder is implicitly a member) and bank-authorized (dual
     * access). The deposit must exist and be neither locked nor
     * withdrawn. The contribution is appended to the deposit's history
     * and added to totalAmount.
     */
    function depositToFamily(uint256 id) external payable onlyIfBankActive onlyAuthorizedUser {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];
        require(!fd.locked, "Family deposit is locked.");
        require(!fd.withdrawn, "Family deposit is withdrawn.");
        require(msg.value > 0, "Deposit amount must be greater than zero.");
        require(
            msg.sender == fd.holder || fd.isParticipant[msg.sender],
            "Not a family deposit member."
        );

        fd.contributions.push(Contribution({
            contributor: msg.sender,
            amount: msg.value,
            timestamp: block.timestamp
        }));
        fd.totalAmount += msg.value;

        emit FamilyContributionMade(
            id,
            msg.sender,
            fd.contributions.length - 1,
            msg.value,
            block.timestamp
        );
    }

    /**
     * @notice Lock a family deposit, fixing its interest rate and starting
     * the shared term
     * @param id The family deposit id
     * @dev Only the holder can lock. The bank's current rate
     * (interestRatePerMinuteBP) is snapshotted into interestRateBPAtLock,
     * so later rate changes do not affect this deposit. The shared term
     * (DEPOSIT_LOCK_MINUTES * 60) starts now; contributions are blocked
     * while the deposit is locked.
     */
    function lockFamilyDeposit(uint256 id) external onlyHolder(id) {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];
        require(!fd.locked, "Family deposit already locked.");
        require(!fd.withdrawn, "Family deposit already withdrawn.");
        require(fd.totalAmount > 0, "Family deposit is empty.");

        fd.interestRateBPAtLock = interestRatePerMinuteBP;
        fd.lockedTimestamp = block.timestamp;
        fd.locked = true;

        emit FamilyDepositLocked(id, fd.interestRateBPAtLock, fd.lockedTimestamp, fd.totalAmount);
    }

    /**
     * @notice Withdraw the entire family deposit with interest after maturity
     * @param id The family deposit id
     * @dev The caller must be the holder or a participant of the deposit
     * (the holder is implicitly a member) and bank-authorized (dual
     * access). The deposit must exist, be locked and matured
     * (DEPOSIT_LOCK_MINUTES * 60 after lock). Interest accrues over full
     * minutes since lock — partial minutes don't count — at the rate
     * fixed at lock time, using the base calculateInterest. The payout
     * (principal + interest) goes to the calling address in one payment.
     * CEI order: the withdrawn flag and reserves are updated before the
     * transfer, so a double withdrawal is impossible.
     */
    function withdrawFamily(uint256 id) external onlyIfBankActive onlyAuthorizedUser {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];
        require(
            msg.sender == fd.holder || fd.canWithdraw[msg.sender],
            "Not a family deposit member."
        );
        require(fd.locked, "Family deposit is not locked.");

        // Check if the shared term has matured
        uint256 maturityTime = fd.lockedTimestamp + (DEPOSIT_LOCK_MINUTES * 60);
        require(block.timestamp >= maturityTime, "Family deposit has not reached maturity.");

        require(!fd.withdrawn, "Family deposit already withdrawn.");

        // Interest accrues over full minutes since lock (base semantics),
        // at the rate fixed at lock time
        uint256 elapsedMinutes = (block.timestamp - fd.lockedTimestamp) / 60;
        uint256 interest = calculateInterest(
            fd.totalAmount,
            fd.interestRateBPAtLock,
            elapsedMinutes
        );

        // Check reserves are sufficient to cover the interest
        require(totalReserves >= interest, "Insufficient reserves to cover interest.");

        uint256 principal = fd.totalAmount;
        uint256 totalPayout = principal + interest;

        // Check contract has sufficient balance
        require(address(this).balance >= totalPayout, "Insufficient contract balance.");

        // Effects: Mark as withdrawn and update reserves BEFORE transfer
        fd.withdrawn = true;
        totalReserves -= interest;

        // Interaction: Transfer the entire payout to the calling address
        (bool success, ) = payable(msg.sender).call{value: totalPayout}("");
        require(success, "Transfer failed.");

        emit FamilyWithdrawn(id, msg.sender, principal, interest, block.timestamp);
    }

    // ============================================
    // FAMILY DEPOSIT VIEW FUNCTIONS
    // ============================================

    /**
     * @notice Get the number of family deposits created
     * @return Number of family deposits
     */
    function getFamilyDepositCount() external view returns (uint256) {
        return nextFamilyDepositId;
    }

    /**
     * @notice Get details of a family deposit
     * @param id The family deposit id
     * @return holder Address of the deposit holder
     * @return totalAmount Total contributed amount (principal)
     * @return interestRateBPAtLock Interest rate fixed at lock (0 before lock)
     * @return lockedTimestamp When the deposit was locked (0 before lock)
     * @return locked Whether the deposit is locked
     * @return withdrawn Whether the deposit has been paid out
     * @return contributionCount Number of contributions in the history
     */
    function getFamilyDeposit(uint256 id)
        external
        view
        returns (
            address holder,
            uint256 totalAmount,
            uint256 interestRateBPAtLock,
            uint256 lockedTimestamp,
            bool locked,
            bool withdrawn,
            uint256 contributionCount
        )
    {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];
        return (
            fd.holder,
            fd.totalAmount,
            fd.interestRateBPAtLock,
            fd.lockedTimestamp,
            fd.locked,
            fd.withdrawn,
            fd.contributions.length
        );
    }

    /**
     * @notice Get the total principal of a family deposit
     * @param id The family deposit id
     * @return Total principal (sum of all contributions) in wei
     */
    function getFamilyTotalPrincipal(uint256 id) external view returns (uint256) {
        familyDepositExists(id);
        return familyDeposits[id].totalAmount;
    }

    /**
     * @notice Get the number of contributions in a family deposit's history
     * @param id The family deposit id
     * @return Number of contributions
     */
    function getFamilyContributionCount(uint256 id) external view returns (uint256) {
        familyDepositExists(id);
        return familyDeposits[id].contributions.length;
    }

    /**
     * @notice Get a single contribution from a family deposit's history
     * @param id The family deposit id
     * @param index Index of the contribution
     * @return contributor Address that contributed
     * @return amount Contributed amount in wei
     * @return timestamp When the contribution was made
     */
    function getFamilyContribution(uint256 id, uint256 index)
        external
        view
        returns (address contributor, uint256 amount, uint256 timestamp)
    {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];
        require(index < fd.contributions.length, "Contribution does not exist.");
        Contribution memory c = fd.contributions[index];
        return (c.contributor, c.amount, c.timestamp);
    }

    /**
     * @notice Get the contribution history of one address within a family deposit
     * @param id The family deposit id
     * @param account Address to filter the history by
     * @return amounts Contributed amounts, in history order
     * @return timestamps Contribution timestamps, in history order
     * @dev Participant removal does not affect the history returned here
     */
    function getFamilyAddressHistory(uint256 id, address account)
        external
        view
        returns (uint256[] memory amounts, uint256[] memory timestamps)
    {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];
        // Count matching contributions first, then fill the arrays
        uint256 count = 0;
        for (uint256 i = 0; i < fd.contributions.length; i++) {
            if (fd.contributions[i].contributor == account) {
                count++;
            }
        }
        amounts = new uint256[](count);
        timestamps = new uint256[](count);
        uint256 j = 0;
        for (uint256 i = 0; i < fd.contributions.length; i++) {
            if (fd.contributions[i].contributor == account) {
                amounts[j] = fd.contributions[i].amount;
                timestamps[j] = fd.contributions[i].timestamp;
                j++;
            }
        }
    }

    /**
     * @notice Preview the interest a family deposit would pay if withdrawn now
     * @param id The family deposit id
     * @return Estimated interest in wei
     * @dev Uses the same formula as withdrawFamily: the rate fixed at lock
     * over full minutes since lock (partial minutes don't count). Returns 0
     * before the deposit is locked; reverts after payout.
     */
    function previewFamilyInterest(uint256 id) external view returns (uint256) {
        familyDepositExists(id);
        FamilyDeposit storage fd = familyDeposits[id];
        require(!fd.withdrawn, "Family deposit already withdrawn.");
        if (!fd.locked) {
            return 0;
        }
        uint256 elapsedMinutes = (block.timestamp - fd.lockedTimestamp) / 60;
        return calculateInterest(
            fd.totalAmount,
            fd.interestRateBPAtLock,
            elapsedMinutes
        );
    }

    /**
     * @notice Check whether an address is a participant of a family deposit
     * @param id The family deposit id
     * @param account Address to check
     * @return True if the address is a participant
     * @dev The holder is implicitly a member but is not stored as a
     * participant, so this returns false for the holder
     */
    function isFamilyParticipant(uint256 id, address account) external view returns (bool) {
        familyDepositExists(id);
        return familyDeposits[id].isParticipant[account];
    }

    /**
     * @notice Check whether a participant currently has withdrawal permission
     * @param id The family deposit id
     * @param account Address to check
     * @return True if the address is a participant and may withdraw
     */
    function canFamilyParticipantWithdraw(uint256 id, address account)
        external
        view
        returns (bool)
    {
        familyDepositExists(id);
        return familyDeposits[id].canWithdraw[account];
    }

    /**
     * @notice Get the current participant list of a family deposit
     * @param id The family deposit id
     * @return Copy of the current participant addresses
     * @dev The holder is not included (implicitly a member)
     */
    function getFamilyParticipants(uint256 id) external view returns (address[] memory) {
        familyDepositExists(id);
        return familyDeposits[id].participants;
    }

    // ============================================
    // VIEW FUNCTIONS
    // ============================================
    
    /**
     * @notice Get the total ETH balance held by the contract
     * @return Contract's ETH balance in wei
     */
    function getEthBalance() external view returns (uint256) {
        return address(this).balance;
    }
    
    /**
     * @notice Get the total reserves available for interest payments
     * @return Total reserves in wei
     */
    function getReserves() external view returns (uint256) {
        return totalReserves;
    }
    
    /**
     * @notice Get the number of deposits for a user
     * @param user Address of the user
     * @return Number of deposits
     */
    function getUserDepositsCount(address user) external view returns (uint256) {
        return deposits[user].length;
    }
    
    /**
     * @notice Get details of a specific deposit
     * @param user Address of the user
     * @param depositIndex Index of the deposit
     * @return amount Principal amount
     * @return depositTimestamp When deposit was made
     * @return interestRateBPAtDeposit Interest rate captured at deposit
     * @return maturityPeriodMinutes Lock period in minutes
     * @return withdrawn Whether deposit has been withdrawn
     */
    function getDeposit(address user, uint256 depositIndex) 
        external 
        view 
        returns (
            uint256 amount,
            uint256 depositTimestamp,
            uint256 interestRateBPAtDeposit,
            uint256 maturityPeriodMinutes,
            bool withdrawn
        ) 
    {
        require(depositIndex < deposits[user].length, "Deposit does not exist.");
        DepositHistory memory userDeposit = deposits[user][depositIndex];
        return (
            userDeposit.amount,
            userDeposit.depositTimestamp,
            userDeposit.interestRateBPAtDeposit,
            userDeposit.maturityPeriodMinutes,
            userDeposit.withdrawn
        );
    }
    
    /**
     * @notice Preview the interest that would be earned if withdrawn now
     * @param user Address of the user
     * @param depositIndex Index of the deposit
     * @return Estimated interest in wei
     */
    function previewInterest(address user, uint256 depositIndex) external view returns (uint256) {
        require(depositIndex < deposits[user].length, "Deposit does not exist.");
        
        DepositHistory memory userDeposit = deposits[user][depositIndex];
        require(!userDeposit.withdrawn, "Deposit already withdrawn.");
        
        uint256 elapsedMinutes = (block.timestamp - userDeposit.depositTimestamp) / 60;
        return calculateInterest(
            userDeposit.amount,
            userDeposit.interestRateBPAtDeposit,
            elapsedMinutes
        );
    }
    
    // ============================================
    // INTERNAL HELPER FUNCTIONS
    // ============================================
    
    /**
     * @notice Calculate interest for a deposit
     * @param principal The principal amount
     * @param rateBP Interest rate in basis points (100 BP = 1%)
     * @param minutesElapsed Number of minutes since deposit
     * @return interest The calculated interest amount
     * @dev Interest = (principal * rateBP / 10000) * minutesElapsed
     * Uses integer math, rounds down. Order optimized to reduce overflow risk.
     */
    function calculateInterest(
        uint256 principal,
        uint256 rateBP,
        uint256 minutesElapsed
    ) internal pure returns (uint256) {
        // Calculate interest per minute: principal * rateBP / 10000
        // Then multiply by elapsed minutes
        // Order reduces overflow risk and is simple for students to understand
        uint256 interestPerMinute = (principal * rateBP) / 10000;
        uint256 interest = interestPerMinute * minutesElapsed;
        return interest;
    }
    
    /**
     * @notice Reverts if the family deposit does not exist
     * @param id The family deposit id
     * @dev A family deposit exists when its id is below the next assignable id
     */
    function familyDepositExists(uint256 id) internal view {
        require(id < nextFamilyDepositId, "Family deposit does not exist.");
    }
    
    // ============================================
    // PREVENT ACCIDENTAL ETH TRANSFERS
    // ============================================
    
    /**
     * @notice Reject direct ETH transfers
     * @dev Users must use deposit() or owner must use addReserves()
     */
    receive() external payable {
        revert("Please use deposit() or addReserves() functions.");
    }
    
    /**
     * @notice Reject calls to non-existent functions
     */
    fallback() external payable {
        revert("Function does not exist. Please use deposit() or addReserves().");
    }
}
