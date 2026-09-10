import 'package:flutter/animation.dart';

/// Motion tokens — purposeful, fast micro-interactions. This is a security
/// operations app: responders need speed, not spectacle. Nothing here should
/// ever make a user wait to act.
class AppMotion {
  AppMotion._();

  static const Duration fast = Duration(milliseconds: 150);
  static const Duration medium = Duration(milliseconds: 250);
  static const Duration slow = Duration(milliseconds: 400);

  static const Curve enter = Curves.easeOutCubic;
  static const Curve exit = Curves.easeInCubic;
  static const Curve standard = Curves.easeInOut;

  /// Per-item stagger delay for list entrance animations — kept short so a
  /// list of 20 items finishes settling well under a second.
  static const Duration staggerStep = Duration(milliseconds: 30);
}
