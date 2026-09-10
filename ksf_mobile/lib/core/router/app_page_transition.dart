import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../theme/app_motion.dart';

/// A fade + subtle slide-up transition used for every top-level route so
/// navigation between login/role-select/dashboard feels considered instead
/// of using the platform's default abrupt push.
CustomTransitionPage<void> buildPageTransition({
  required Widget child,
  required GoRouterState state,
}) {
  return CustomTransitionPage<void>(
    key: state.pageKey,
    child: child,
    transitionDuration: AppMotion.medium,
    reverseTransitionDuration: AppMotion.medium,
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      final fade = CurvedAnimation(parent: animation, curve: AppMotion.enter);
      final slide = Tween<Offset>(begin: const Offset(0, 0.03), end: Offset.zero).animate(fade);
      return FadeTransition(opacity: fade, child: SlideTransition(position: slide, child: child));
    },
  );
}
