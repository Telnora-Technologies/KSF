import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

/// Picks an image and returns it as a `data:image/jpeg;base64,...` string —
/// the exact format every photo/media field on this backend expects
/// (see RegisterUser/badges/VIP passes/lost & found, all base64 JSON, not multipart).
class PhotoPickerField extends StatefulWidget {
  const PhotoPickerField({super.key, required this.onChanged, this.label = 'Photo'});

  final ValueChanged<String> onChanged;
  final String label;

  @override
  State<PhotoPickerField> createState() => _PhotoPickerFieldState();
}

class _PhotoPickerFieldState extends State<PhotoPickerField> {
  String? _base64;
  bool _isPicking = false;

  Future<void> _pick() async {
    setState(() => _isPicking = true);
    try {
      final picked = await ImagePicker().pickImage(source: ImageSource.gallery, imageQuality: 70);
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      final base64Str = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      setState(() => _base64 = base64Str);
      widget.onChanged(base64Str);
    } finally {
      if (mounted) setState(() => _isPicking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: _isPicking ? null : _pick,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          border: Border.all(color: _base64 == null ? AppColors.neutral : AppColors.success),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          children: [
            Icon(
              _base64 == null ? Icons.add_a_photo_outlined : Icons.check_circle,
              color: _base64 == null ? AppColors.neutral : AppColors.success,
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(_base64 == null ? '${widget.label} (required)' : '${widget.label} selected'),
            ),
            if (_isPicking) const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
          ],
        ),
      ),
    );
  }
}
