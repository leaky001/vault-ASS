// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title TimeLockedVault
 * @dev A smart contract that allows users to deposit and lock funds for a specified time period.
 * Withdrawal is only possible after the lock time expires.
 */
contract TimeLockedVault {
    // Structure to hold locked funds information
    struct LockedFunds {
        uint256 amount;
        uint256 unlockTime;
    }

    // Mapping from user address to their locked funds
    mapping(address => LockedFunds) private _lockedFunds;

    // Events
    event FundsDeposited(address indexed user, uint256 amount, uint256 unlockTime);
    event FundsWithdrawn(address indexed user, uint256 amount);

    /**
     * @dev Deposit funds and lock them for a specified duration
     * @param unlockTime The timestamp when funds can be withdrawn
     */
    function deposit(uint256 unlockTime) external payable {
        require(msg.value > 0, "Deposit amount must be greater than 0");
        require(unlockTime > block.timestamp, "Unlock time must be in the future");
        require(_lockedFunds[msg.sender].amount == 0, "User already has locked funds");

        _lockedFunds[msg.sender] = LockedFunds({
            amount: msg.value,
            unlockTime: unlockTime
        });

        emit FundsDeposited(msg.sender, msg.value, unlockTime);
    }

    /**
     * @dev Withdraw funds after the lock time has expired
     */
    function withdraw() external {
        LockedFunds memory userFunds = _lockedFunds[msg.sender];
        require(userFunds.amount > 0, "No funds locked for this user");
        require(block.timestamp >= userFunds.unlockTime, "Funds are still locked");

        uint256 amount = userFunds.amount;

        // Reset user's locked funds before transfer to prevent reentrancy
        _lockedFunds[msg.sender].amount = 0;

        // Transfer funds to user
        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "Transfer failed");

        emit FundsWithdrawn(msg.sender, amount);
    }

    /**
     * @dev Get the locked funds information for a user
     * @param user The address of the user
     * @return amount The amount of locked funds
     * @return unlockTime The timestamp when funds can be withdrawn
     */
    function getLockedFunds(address user) external view returns (uint256 amount, uint256 unlockTime) {
        LockedFunds memory userFunds = _lockedFunds[user];
        return (userFunds.amount, userFunds.unlockTime);
    }

    /**
     * @dev Check if funds are available for withdrawal
     * @param user The address of the user
     * @return True if funds can be withdrawn, false otherwise
     */
    function canWithdraw(address user) external view returns (bool) {
        LockedFunds memory userFunds = _lockedFunds[user];
        return userFunds.amount > 0 && block.timestamp >= userFunds.unlockTime;
    }

    /**
     * @dev Get the remaining lock time for a user's funds
     * @param user The address of the user
     * @return The remaining seconds until unlock, or 0 if already unlocked or no funds
     */
    function getRemainingLockTime(address user) external view returns (uint256) {
        LockedFunds memory userFunds = _lockedFunds[user];
        if (userFunds.amount == 0 || block.timestamp >= userFunds.unlockTime) {
            return 0;
        }
        return userFunds.unlockTime - block.timestamp;
    }
}
