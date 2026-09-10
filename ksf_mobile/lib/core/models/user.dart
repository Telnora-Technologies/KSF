/// Mirrors pkg/users/model/users.go's Users struct JSON shape.
class AppUser {
  final int id;
  final String firstname;
  final String lastname;
  final String othername;
  final String userName;
  final String photo;
  final String contact;
  final String? email;
  final String? rank;
  final String? status;
  final List<UserRole> roles;
  final List<UserUnit> units;

  AppUser({
    required this.id,
    required this.firstname,
    required this.lastname,
    required this.othername,
    required this.userName,
    required this.photo,
    required this.contact,
    this.email,
    this.rank,
    this.status,
    this.roles = const [],
    this.units = const [],
  });

  String get fullName => '$firstname $lastname'.trim();

  /// The distinct role-name strings this user holds (e.g. "admin", "unit_head").
  List<String> get roleNames =>
      roles.map((r) => r.role?.name).whereType<String>().toList();

  factory AppUser.fromJson(Map<String, dynamic> json) {
    return AppUser(
      id: json['id'] as int,
      firstname: json['firstname'] as String? ?? '',
      lastname: json['lastname'] as String? ?? '',
      othername: json['othername'] as String? ?? '',
      userName: json['user_name'] as String? ?? '',
      photo: json['photo'] as String? ?? '',
      contact: json['contact'] as String? ?? '',
      email: json['email'] as String?,
      rank: json['rank'] as String?,
      status: json['status'] as String?,
      roles: (json['roles'] as List<dynamic>? ?? [])
          .map((r) => UserRole.fromJson(r as Map<String, dynamic>))
          .toList(),
      units: (json['units'] as List<dynamic>? ?? [])
          .map((u) => UserUnit.fromJson(u as Map<String, dynamic>))
          .toList(),
    );
  }
}

class UserRole {
  final int id;
  final RoleInfo? role;

  UserRole({required this.id, this.role});

  factory UserRole.fromJson(Map<String, dynamic> json) {
    return UserRole(
      id: json['id'] as int? ?? 0,
      role: json['role'] != null
          ? RoleInfo.fromJson(json['role'] as Map<String, dynamic>)
          : null,
    );
  }
}

class RoleInfo {
  final int id;
  final String name;

  RoleInfo({required this.id, required this.name});

  factory RoleInfo.fromJson(Map<String, dynamic> json) {
    return RoleInfo(
      id: json['id'] as int? ?? 0,
      name: json['name'] as String? ?? '',
    );
  }
}

class UserUnit {
  final int unitId;
  final String? unitName;

  UserUnit({required this.unitId, this.unitName});

  factory UserUnit.fromJson(Map<String, dynamic> json) {
    return UserUnit(
      unitId: json['unit_id'] as int? ?? 0,
      unitName: (json['unit'] as Map<String, dynamic>?)?['name'] as String?,
    );
  }
}
