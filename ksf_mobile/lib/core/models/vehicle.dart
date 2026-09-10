class Vehicle {
  final int id;
  final String plateNumber;
  final String make;
  final String model;
  final String color;
  final int? ownerId;
  final String? ownerName;

  Vehicle({
    required this.id,
    required this.plateNumber,
    this.make = '',
    this.model = '',
    this.color = '',
    this.ownerId,
    this.ownerName,
  });

  factory Vehicle.fromJson(Map<String, dynamic> json) {
    final owner = json['owner'] as Map<String, dynamic>?;
    return Vehicle(
      id: json['id'] as int,
      plateNumber: json['plate_number'] as String? ?? '',
      make: json['make'] as String? ?? '',
      model: json['model'] as String? ?? '',
      color: json['color'] as String? ?? '',
      ownerId: json['owner_id'] as int?,
      ownerName: owner != null ? owner['name'] as String? : null,
    );
  }
}
