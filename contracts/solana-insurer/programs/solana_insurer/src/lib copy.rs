use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, Transfer};

declare_id!("HaTUEXfRrrHpJTijuqdXsx6R7Qeboc1rbe8a2fF926wM");

#[program]
pub mod solana_insurer {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, authority: Pubkey) -> Result<()> {
        let state = &mut ctx.accounts.state;
        state.authority = authority;
        state.usdc_mint = ctx.accounts.usdc_mint.key();
        state.vault = ctx.accounts.vault.key();
        state.total_liabilities = 0;
        state.bump = ctx.bumps.state;
        Ok(())
    }

    // lock USDC: user -> vault
    pub fn mint_liability(ctx: Context<MintLiability>, amount: u64) -> Result<()> {
        let state = &mut ctx.accounts.state;
        let user = &ctx.accounts.authority;
        let user_usdc = &ctx.accounts.user_usdc_account;
        let vault = &ctx.accounts.vault;
        let token_program = &ctx.accounts.token_program;

        // transfer USDC from user to vault
        let cpi_accounts = Transfer {
            from: user_usdc.to_account_info(),
            to: vault.to_account_info(),
            authority: user.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(token_program.to_account_info(), cpi_accounts);
        token::transfer(cpi_ctx, amount)?;

        state.total_liabilities = state
            .total_liabilities
            .checked_add(amount)
            .ok_or(ErrorCode::Overflow)?;
        Ok(())
    }

    // unlock USDC: vault -> user
    pub fn redeem_liability(ctx: Context<RedeemLiability>, amount: u64) -> Result<()> {
        let state = &mut ctx.accounts.state;
        let user_usdc = &ctx.accounts.user_usdc_account;
        let vault = &ctx.accounts.vault;
        let token_program = &ctx.accounts.token_program;

        require!(
            amount <= state.total_liabilities,
            ErrorCode::InsufficientLiabilities
        );

        let bump = state.bump;
        let seeds: &[&[u8]] = &[b"state", &[bump]];
        let signer_seeds = &[seeds];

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

        state.total_liabilities = state
            .total_liabilities
            .checked_sub(amount)
            .ok_or(ErrorCode::Overflow)?;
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

    /// authority that controls insurer
    /// CHECK: external wallet, we just store the key
    pub authority: UncheckedAccount<'info>,

    #[account(mut)]
    pub payer: Signer<'info>,

    /// CHECK: USDC mint, key stored in state
    pub usdc_mint: UncheckedAccount<'info>,

    /// CHECK: USDC vault token account (ATA of state PDA)
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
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

    #[account(mut)]
    pub authority: Signer<'info>,

    /// CHECK: user's USDC ATA
    #[account(mut)]
    pub user_usdc_account: UncheckedAccount<'info>,

    /// CHECK: vault token account (must be the one in state)
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,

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

    #[account(mut)]
    pub authority: Signer<'info>,

    /// CHECK: user's USDC ATA
    #[account(mut)]
    pub user_usdc_account: UncheckedAccount<'info>,

    /// CHECK: vault token account
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

#[account]
pub struct State {
    pub authority: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub total_liabilities: u64,
    pub bump: u8,
}

impl State {
    pub const LEN: usize = 32 + 32 + 32 + 8 + 1;
}

#[error_code]
pub enum ErrorCode {
    #[msg("Math overflow")]
    Overflow,
    #[msg("Not enough liabilities to redeem this amount")]
    InsufficientLiabilities,
}
