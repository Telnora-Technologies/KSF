import 'package:flutter/material.dart';

/// Semantic colors for a command-and-control security app: serious,
/// high-contrast, trustworthy. Deep navy/ink as the anchor, a single
/// confident accent, and unambiguous status colors used consistently
/// for shift/incident/operation state everywhere in the app.
class AppColors {
  AppColors._();

  static const Color ink = Color(0xFF0F1226); // near-black navy, primary surface anchor
  static const Color navy = Color(0xFF1A1A2E); // seed / brand
  static const Color slate = Color(0xFF3C4256); // secondary text on light
  static const Color accent = Color(0xFF3D5AFE); // confident blue, primary actions
  static const Color accentSoft = Color(0xFFE8ECFF);

  static const Color success = Color(0xFF1E8E5A); // on-duty, resolved, active
  static const Color successSoft = Color(0xFFE3F5EC);
  static const Color warning = Color(0xFFB5670A); // late, pending, in-progress
  static const Color warningSoft = Color(0xFFFCEFDD);
  static const Color danger = Color(0xFFB01E3A); // critical, missed, emergency
  static const Color dangerSoft = Color(0xFFFBE4E9);
  static const Color neutral = Color(0xFF6B7280); // off-duty, closed, inactive
  static const Color neutralSoft = Color(0xFFEEF0F3);
}
