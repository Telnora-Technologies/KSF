import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/user.dart';
import '../data/users_admin_api.dart';

final usersAdminApiProvider = Provider<UsersAdminApi>((ref) => UsersAdminApi());

final allUsersProvider = FutureProvider.autoDispose<List<AppUser>>((ref) {
  return ref.watch(usersAdminApiProvider).getAllUsers();
});
