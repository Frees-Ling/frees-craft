#!/usr/bin/env bash
# source this file in Bash or Zsh; only sets variables in current shell.
if [ -z "${ANTHROPIC_AUTH_TOKEN:-}" ]; then
  printf 'DeepSeek API Key (hidden): ' >&2
  stty -echo
  IFS= read -r ANTHROPIC_AUTH_TOKEN
  stty echo
  printf '\n' >&2
fi
export ANTHROPIC_AUTH_TOKEN
export ANTHROPIC_BASE_URL='https://api.deepseek.com/anthropic'
export ANTHROPIC_MODEL='deepseek-flash[1m]'
export ANTHROPIC_DEFAULT_OPUS_MODEL='deepseek-flash[1m]'
export ANTHROPIC_DEFAULT_SONNET_MODEL='deepseek-flash[1m]'
export ANTHROPIC_DEFAULT_HAIKU_MODEL='deepseek-flash'
export CLAUDE_CODE_SUBAGENT_MODEL='deepseek-flash'
export CLAUDE_CODE_EFFORT_LEVEL='max'
export CLAUDE_CODE_AUTO_COMPACT_WINDOW='786432'
# An existing ANTHROPIC_API_KEY may conflict with auth-token mode.
unset ANTHROPIC_API_KEY
printf 'DeepSeek Flash environment configured for this shell. Run claude.\n'
