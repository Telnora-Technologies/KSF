class ParkingZone {
  final int id;
  final String name;
  final String address;
  final int capacity;
  final int occupied;
  final bool isOpen;

  ParkingZone({
    required this.id,
    required this.name,
    required this.address,
    this.capacity = 0,
    this.occupied = 0,
    this.isOpen = true,
  });

  factory ParkingZone.fromJson(Map<String, dynamic> json) {
    return ParkingZone(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      address: json['address'] as String? ?? '',
      capacity: json['capacity'] as int? ?? 0,
      occupied: json['occupied'] as int? ?? 0,
      isOpen: json['is_open'] as bool? ?? true,
    );
  }
}
