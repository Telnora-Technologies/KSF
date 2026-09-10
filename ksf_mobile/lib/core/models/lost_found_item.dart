class LostFoundItem {
  final int id;
  final String type;
  final String description;
  final String addressName;
  final String photo;
  final String? claimerName;
  final String? claimerPhone;
  final DateTime createdAt;

  LostFoundItem({
    required this.id,
    required this.type,
    required this.description,
    this.addressName = '',
    this.photo = '',
    this.claimerName,
    this.claimerPhone,
    required this.createdAt,
  });

  bool get isClaimed => claimerName != null && claimerName!.isNotEmpty;

  factory LostFoundItem.fromJson(Map<String, dynamic> json) {
    final address = json['address'] as Map<String, dynamic>?;
    return LostFoundItem(
      id: json['id'] as int,
      type: json['type'] as String? ?? '',
      description: json['description'] as String? ?? '',
      addressName: address != null ? address['name'] as String? ?? '' : '',
      photo: json['photo'] as String? ?? '',
      claimerName: json['claimer_name'] as String?,
      claimerPhone: json['claimer_phone'] as String?,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
