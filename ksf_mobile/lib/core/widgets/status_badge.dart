import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

enum BadgeTone { success, warning, danger, neutral, info }

/// A small colored pill for status text (On Duty / Late / Resolved / etc.) —
/// use consistently everywhere a status is shown so meaning stays unambiguous
/// across shifts, incidents, and operations.
class StatusBadge extends StatelessWidget {
  const StatusBadge({super.key, required this.label, required this.tone});

  final String label;
  final BadgeTone tone;

  @override
  Widget build(BuildContext context) {
    final (fg, bg) = switch (tone) {
      BadgeTone.success => (AppColors.success, AppColors.successSoft),
      BadgeTone.warning => (AppColors.warning, AppColors.warningSoft),
      BadgeTone.danger => (AppColors.danger, AppColors.dangerSoft),
      BadgeTone.neutral => (AppColors.neutral, AppColors.neutralSoft),
      BadgeTone.info => (AppColors.accent, AppColors.accentSoft),
    };

    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Text(
        label,
        style: TextStyle(color: fg, fontWeight: FontWeight.w600, fontSize: 12),
      ),
    );
  }
}
