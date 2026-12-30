"""Tavern mode: DMs the house approves and tables it accepts.

Revision ID: tav3rn500001
Revises: h0use5000d1e
Create Date: 2026-12-29

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "tav3rn500001"
down_revision: Union[str, None] = "h0use5000d1e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("status", sa.String(10), server_default="active", nullable=False))
    op.add_column("users", sa.Column("trusted", sa.Boolean(), server_default=sa.text("false"), nullable=False))
    op.add_column("users", sa.Column("about", sa.String(300), server_default="", nullable=False))
    op.create_table(
        "bookings",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), primary_key=True),
        # The record stays when an adventure or an account is deleted, so the names are copied.
        sa.Column("campaign_id", sa.UUID(), sa.ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True),
        sa.Column("user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("dm_name", sa.String(120), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("hours", sa.Float(), nullable=False),
        sa.Column("people", sa.Integer(), nullable=False),
        sa.Column("note", sa.String(400), nullable=False),
        sa.Column("reply", sa.String(400), nullable=False),
        sa.Column("place", sa.String(60), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    for col in ("campaign_id", "user_id", "starts_at"):
        op.create_index(f"ix_bookings_{col}", "bookings", [col])


def downgrade() -> None:
    op.drop_table("bookings")
    for col in ("about", "trusted", "status"):
        op.drop_column("users", col)
