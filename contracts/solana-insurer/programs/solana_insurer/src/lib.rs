use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

// Must match the deployed program id on testnet
declare_id!("8NWZxdtcPzyrHpHK298ZoSVHqwow7V4drHudfDKphUD2");

#[program]
pub mod solana_insurer {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let state = &mut ctx.accounts.state;
        state.usdc_mint = ctx.accounts.usdc_mint.key();
        state.vault = ctx.accounts.vault.key();
        state.total_liabilities = 0;
        state.bump = ctx.bumps.state;
        Ok(())
    }

    /// Initialize a user's liability tracking account
    /// Must be called before a user can lock USDC
    pub fn initialize_user_liability(ctx: Context<InitializeUserLiability>) -> Result<()> {
        let user_liability = &mut ctx.accounts.user_liability;
        user_liability.user = ctx.accounts.user.key();
        user_liability.amount = 0;
        Ok(())
    }

    /// Lock USDC: user -> vault
    /// User must have initialized their liability account first
    pub fn mint_liability(ctx: Context<MintLiability>, amount: u64) -> Result<()> {
        require!(amount > 0, ErrorCode::InvalidAmount);

        let state = &mut ctx.accounts.state;
        let user_liability = &mut ctx.accounts.user_liability;
        let user = &ctx.accounts.user;
        let user_usdc = &ctx.accounts.user_usdc_account;
        let vault = &ctx.accounts.vault;
        let token_program = &ctx.accounts.token_program;

        // Transfer USDC from user to vault
        let cpi_accounts = Transfer {
            from: user_usdc.to_account_info(),
            to: vault.to_account_info(),
            authority: user.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(token_program.to_account_info(), cpi_accounts);
        token::transfer(cpi_ctx, amount)?;

        // Update user's liability
        user_liability.amount = user_liability
            .amount
            .checked_add(amount)
            .ok_or(ErrorCode::Overflow)?;

        // Update global liabilities
        state.total_liabilities = state
            .total_liabilities
            .checked_add(amount)
            .ok_or(ErrorCode::Overflow)?;

        Ok(())
    }

    /// Unlock USDC: vault -> user
    /// User can only redeem their own locked funds
    pub fn redeem_liability(ctx: Context<RedeemLiability>, amount: u64) -> Result<()> {
        require!(amount > 0, ErrorCode::InvalidAmount);

        let state = &mut ctx.accounts.state;
        let user_liability = &mut ctx.accounts.user_liability;
        let user_usdc = &ctx.accounts.user_usdc_account;
        let vault = &ctx.accounts.vault;
        let token_program = &ctx.accounts.token_program;

        // Ensure user has enough liability to redeem
        require!(
            amount <= user_liability.amount,
            ErrorCode::InsufficientUserLiability
        );

        // Ensure vault has enough balance (clearer error than token program failure)
        require!(
            vault.amount >= amount,
            ErrorCode::InsufficientVaultBalance
        );

        // PDA signer seeds for vault transfer
        let bump = state.bump;
        let seeds: &[&[u8]] = &[b"state", &[bump]];
        let signer_seeds = &[seeds];

        // Transfer USDC from vault to user
        let cpi_accounts = Transfer {
            from: vault.to_account_info(),
            to: user_usdc.to_account_info(),
            authority: state.to_account_info(),
        };
        let cpi_ctx = CpiContext::new_with_signer(
            token_program.to_account_info(),
            cpi_accounts,
            signer_seeds,
        );
        token::transfer(cpi_ctx, amount)?;

        // Update user's liability
        user_liability.amount = user_liability
            .amount
            .checked_sub(amount)
            .ok_or(ErrorCode::Underflow)?;

        // Update global liabilities
        state.total_liabilities = state
            .total_liabilities
            .checked_sub(amount)
            .ok_or(ErrorCode::Underflow)?;

        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = payer,
        seeds = [b"state"],
        bump,
        space = 8 + State::LEN
    )]
    pub state: Account<'info, State>,

    #[account(mut)]
    pub payer: Signer<'info>,

    /// USDC mint account
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,

    /// USDC vault token account (must be owned by state PDA)
    #[account(
        mut,
        constraint = vault.owner == state.key() @ ErrorCode::InvalidVaultOwner,
        constraint = vault.mint == usdc_mint.key() @ ErrorCode::InvalidVaultMint,
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitializeUserLiability<'info> {
    /// User initializing their liability account
    #[account(mut)]
    pub user: Signer<'info>,

    /// User's liability tracking account
    #[account(
        init,
        payer = user,
        seeds = [b"user_liability", user.key().as_ref()],
        bump,
        space = 8 + UserLiability::LEN
    )]
    pub user_liability: Account<'info, UserLiability>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MintLiability<'info> {
    #[account(
        mut,
        seeds = [b"state"],
        bump = state.bump,
    )]
    pub state: Account<'info, State>,

    /// User locking their USDC
    #[account(mut)]
    pub user: Signer<'info>,

    /// User's liability tracking account (must already be initialized)
    #[account(
        mut,
        seeds = [b"user_liability", user.key().as_ref()],
        bump,
        constraint = user_liability.user == user.key() @ ErrorCode::InvalidUserLiability,
    )]
    pub user_liability: Account<'info, UserLiability>,

    /// User's USDC token account
    #[account(
        mut,
        constraint = user_usdc_account.owner == user.key() @ ErrorCode::InvalidTokenAccountOwner,
        constraint = user_usdc_account.mint == state.usdc_mint @ ErrorCode::InvalidTokenMint,
    )]
    pub user_usdc_account: Account<'info, TokenAccount>,

    /// Vault token account (must match state + invariants)
    #[account(
        mut,
        constraint = vault.key() == state.vault @ ErrorCode::InvalidVault,
        constraint = vault.owner == state.key() @ ErrorCode::InvalidVaultOwner,
        constraint = vault.mint == state.usdc_mint @ ErrorCode::InvalidVaultMint,
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct RedeemLiability<'info> {
    #[account(
        mut,
        seeds = [b"state"],
        bump = state.bump,
    )]
    pub state: Account<'info, State>,

    /// User redeeming their USDC
    #[account(mut)]
    pub user: Signer<'info>,

    /// User's liability tracking account
    #[account(
        mut,
        seeds = [b"user_liability", user.key().as_ref()],
        bump,
        constraint = user_liability.user == user.key() @ ErrorCode::InvalidUserLiability,
    )]
    pub user_liability: Account<'info, UserLiability>,

    /// User's USDC token account
    #[account(
        mut,
        constraint = user_usdc_account.owner == user.key() @ ErrorCode::InvalidTokenAccountOwner,
        constraint = user_usdc_account.mint == state.usdc_mint @ ErrorCode::InvalidTokenMint,
    )]
    pub user_usdc_account: Account<'info, TokenAccount>,

    /// Vault token account (must match state + invariants)
    #[account(
        mut,
        constraint = vault.key() == state.vault @ ErrorCode::InvalidVault,
        constraint = vault.owner == state.key() @ ErrorCode::InvalidVaultOwner,
        constraint = vault.mint == state.usdc_mint @ ErrorCode::InvalidVaultMint,
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

#[account]
pub struct State {
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub total_liabilities: u64,
    pub bump: u8,
}

impl State {
    pub const LEN: usize = 32 + 32 + 8 + 1;
}

#[account]
pub struct UserLiability {
    pub user: Pubkey,
    pub amount: u64,
}

impl UserLiability {
    pub const LEN: usize = 32 + 8;
}

#[error_code]
pub enum ErrorCode {
    #[msg("Math overflow")]
    Overflow,
    #[msg("Math underflow")]
    Underflow,
    #[msg("Not enough user liability to redeem this amount")]
    InsufficientUserLiability,
    #[msg("Vault owner must be the state PDA")]
    InvalidVaultOwner,
    #[msg("Vault mint must match state USDC mint")]
    InvalidVaultMint,
    #[msg("Vault does not match state vault")]
    InvalidVault,
    #[msg("Token account owner does not match user")]
    InvalidTokenAccountOwner,
    #[msg("Token account mint does not match state USDC mint")]
    InvalidTokenMint,
    #[msg("User liability record does not match signer")]
    InvalidUserLiability,
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Vault does not have enough balance")]
    InsufficientVaultBalance,
}
