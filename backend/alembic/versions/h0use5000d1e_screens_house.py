"""Screens (a TV as the table), the house (tables tonight, who can join), half-size tokens.

Revision ID: h0use5000d1e
Revises: c0mbat5000b1
Create Date: 2026-12-29

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "h0use5000d1e"
down_revision: Union[str, None] = "c0mbat5000b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSONB = postgresql.JSONB(astext_type=sa.Text())


def upgrade() -> None:
    op.add_column("users", sa.Column("password_changed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("campaigns", sa.Column("table_open", sa.Boolean(), server_default=sa.text("false"), nullable=False))
    op.add_column("campaigns", sa.Column("table_info", JSONB, server_default=sa.text("'{}'::jsonb"), nullable=False))
    op.alter_column("tokens", "size", type_=sa.Float(), existing_type=sa.Integer(), existing_nullable=False)
    for col in ("grid_size", "grid_offset_x", "grid_offset_y"):  # 70.3 pixels a square is normal
        op.alter_column("maps", col, type_=sa.Float(), existing_type=sa.Integer(), existing_nullable=False)
    op.create_table(
        "house_settings",
        sa.Column("key", sa.String(40), primary_key=True),
        sa.Column("value", JSONB, nullable=False),
    )
    op.create_table(
        "screens",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), primary_key=True),
        sa.Column("code", sa.String(8), nullable=False),
        sa.Column("secret", sa.String(64), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("campaign_id", sa.UUID(), sa.ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True),
        sa.Column("settings", JSONB, nullable=False),
        sa.Column("view", JSONB, nullable=False),
        sa.Column("last_seen", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_screens_code", "screens", ["code"], unique=True)
    op.create_index("ix_screens_secret", "screens", ["secret"], unique=True)
    op.create_index("ix_screens_campaign_id", "screens", ["campaign_id"])


def downgrade() -> None:
    op.drop_table("screens")
    op.drop_table("house_settings")
    for col in ("grid_size", "grid_offset_x", "grid_offset_y"):
        op.alter_column("maps", col, type_=sa.Integer(), existing_type=sa.Float(), existing_nullable=False,
                        postgresql_using=f"round({col})::integer")
    op.alter_column("tokens", "size", type_=sa.Integer(), existing_type=sa.Float(), existing_nullable=False,
                    postgresql_using="round(size)::integer")
    op.drop_column("campaigns", "table_info")
    op.drop_column("campaigns", "table_open")
    op.drop_column("users", "password_changed_at")
