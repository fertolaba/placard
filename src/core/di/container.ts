import { ApiGarmentRepository } from '../../data/repositories/ApiGarmentRepository';
import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import { createSqliteGarmentRepository } from '../../data/repositories/createSqliteGarmentRepository';
import { AsyncStorageFotosSinDetalleRepository } from '../../data/repositories/AsyncStorageFotosSinDetalleRepository';
import { AsyncStorageGestoDelMazoRepository } from '../../data/repositories/AsyncStorageGestoDelMazoRepository';
import { AsyncStorageProfileRepository } from '../../data/repositories/AsyncStorageProfileRepository';
import { AsyncStorageRecientesRepository } from '../../data/repositories/AsyncStorageRecientesRepository';
import { AsyncStorageReferenteRepository } from '../../data/repositories/AsyncStorageReferenteRepository';
import { AsyncStorageFavoriteStylesRepository } from '../../data/repositories/AsyncStorageFavoriteStylesRepository';
import { AsyncStorageSavedOutfitRepository } from '../../data/repositories/AsyncStorageSavedOutfitRepository';
import { AsyncStorageAccountLocalData } from '../../data/storage/AsyncStorageAccountLocalData';
import { SupabaseAuthRepository } from '../../data/repositories/SupabaseAuthRepository';
import { SupabaseGarmentRepository } from '../../data/repositories/SupabaseGarmentRepository';
import { SupabaseOutfitFeedbackRepository } from '../../data/repositories/SupabaseOutfitFeedbackRepository';
import { DisabledOutfitFeedbackRepository } from '../../data/repositories/DisabledOutfitFeedbackRepository';
import { DisabledModeloDeCalzadoRepository } from '../../data/repositories/DisabledModeloDeCalzadoRepository';
import { SupabaseModeloDeCalzadoRepository } from '../../data/repositories/SupabaseModeloDeCalzadoRepository';
import { DisabledFotosPropiasRepository } from '../../data/repositories/DisabledFotosPropiasRepository';
import { DisabledPrendasDeFotoRepository } from '../../data/repositories/DisabledPrendasDeFotoRepository';
import { DisabledReferenteCatalogRepository } from '../../data/repositories/DisabledReferenteCatalogRepository';
import { DisabledVersionesReferenteRepository } from '../../data/repositories/DisabledVersionesReferenteRepository';
import { SupabaseFotosPropiasRepository } from '../../data/repositories/SupabaseFotosPropiasRepository';
import { SupabasePrendasDeFotoRepository } from '../../data/repositories/SupabasePrendasDeFotoRepository';
import { SupabaseReferenteCatalogRepository } from '../../data/repositories/SupabaseReferenteCatalogRepository';
import { SupabaseVersionesReferenteRepository } from '../../data/repositories/SupabaseVersionesReferenteRepository';
import { PRENDAS_DE_FOTOS } from '../../data/seed/prendasDeFotos';
import { newUuid } from '../../data/ids/newUuid';
import { SupabaseCopiaParaBuscar } from '../../data/supabase/SupabaseCopiaParaBuscar';
import { SupabasePhotoStorage } from '../../data/supabase/SupabasePhotoStorage';
import { UnconfiguredAuthRepository } from '../../data/repositories/UnconfiguredAuthRepository';
import { createSupabaseClient } from '../../data/supabase/supabaseClient';
import { AsyncStorageAccesoriosEnOutfitsRepository } from '../../data/repositories/AsyncStorageAccesoriosEnOutfitsRepository';
import { AsyncStorageSeasonPreferenceRepository } from '../../data/repositories/AsyncStorageSeasonPreferenceRepository';
import { AsyncStorageThemePreferenceRepository } from '@/domain/repositories/AsyncStorageThemePreferenceRepository';
import { createColorDetector } from '../../data/color/createColorDetector';
import { createBackgroundRemover } from '../../data/imaging/createBackgroundRemover';
import { createEditorDeFoto } from '../../data/imaging/createEditorDeFoto';
import { createDetectorDeFondo } from '../../data/imaging/createDetectorDeFondo';
import { DetectorDeFondoConMemoria } from '../../data/imaging/DetectorDeFondoConMemoria';
import { createPhotoStorage } from '../../data/photos/createPhotoStorage';
import { HttpClient } from '../../data/http/HttpClient';
import type { AuthRepository, CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { FotosPropiasRepository } from '../../domain/repositories/FotosPropiasRepository';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import type { ModeloDeCalzadoRepository } from '../../domain/repositories/ModeloDeCalzadoRepository';
import type { OutfitFeedbackRepository } from '../../domain/repositories/OutfitFeedbackRepository';
import type { PrendasDeFotoRepository } from '../../domain/repositories/PrendasDeFotoRepository';
import type { ReferenteCatalogRepository } from '../../domain/repositories/ReferenteCatalogRepository';
import type { VersionesReferenteRepository } from '../../domain/repositories/VersionesReferenteRepository';
import type { CopiaParaBuscar } from '../../domain/services/CopiaParaBuscar';
import type { PhotoStorage } from '../../domain/services/PhotoStorage';
import type { SessionCache } from '../../domain/services/SessionCache';
import { AcomodarCalzado } from '../../domain/usecases/AcomodarCalzado';
import { AddGarment } from '../../domain/usecases/AddGarment';
import { AddGarmentWithPhoto } from '../../domain/usecases/AddGarmentWithPhoto';
import { BuscarReferentes } from '../../domain/usecases/BuscarReferentes';
import { ClearSessionData } from '../../domain/usecases/ClearSessionData';
import { CombinarPrenda } from '../../domain/usecases/CombinarPrenda';
import { CompletarDatosDePrendas, SePuedeGuardarDetalle } from '../../domain/usecases/CompletarDatosDePrendas';
import { DeleteAccount } from '../../domain/usecases/DeleteAccount';
import { DeleteGarment } from '../../domain/usecases/DeleteGarment';
import { GetFavoriteStyles, SetFavoriteStyles } from '../../domain/usecases/FavoriteStyles';
import { GetSavedOutfits } from '../../domain/usecases/GetSavedOutfits';
import { LimpiarGuardados } from '../../domain/usecases/LimpiarGuardados';
import { ToggleSavedOutfit } from '../../domain/usecases/ToggleSavedOutfit';
import { GuardarOutfitPropio } from '../../domain/usecases/GuardarOutfitPropio';
import { AgregarFotoPropia, GetFotosPropias, QuitarFotoPropia } from '../../domain/usecases/FotosPropias';
import { DetectGarmentColor } from '../../domain/usecases/DetectGarmentColor';
import { GetArtistas } from '../../domain/usecases/GetArtistas';
import { GetFichaReferente } from '../../domain/usecases/GetFichaReferente';
import { GetGarment } from '../../domain/usecases/GetGarment';
import { GetGarments } from '../../domain/usecases/GetGarments';
import { GetLooksReferente } from '../../domain/usecases/GetLooksReferente';
import { OcultarLook } from '../../domain/usecases/OcultarLook';
import { GetProfile } from '../../domain/usecases/GetProfile';
import { GetReferentes } from '../../domain/usecases/GetReferentes';
import { GetReferentesGuardados } from '../../domain/usecases/GetReferentesGuardados';
import { GestoDelMazo } from '../../domain/usecases/GestoDelMazo';
import { GetAccesoriosEnOutfits } from '../../domain/usecases/GetAccesoriosEnOutfits';
import { GetSeasonPreference } from '../../domain/usecases/GetSeasonPreference';
import { GetSession } from '../../domain/usecases/GetSession';
import { GetStyleMatches } from '../../domain/usecases/GetStyleMatches';
import { GetThemeMode } from '../../domain/usecases/GetThemeMode';
import { GetWardrobeStats } from '../../domain/usecases/GetWardrobeStats';
import { AgregarReferente, GetMisReferentes, QuitarReferente } from '../../domain/usecases/MisReferentes';
import { GetPrendasAnalizadas, MirarPrendasDeFoto } from '../../domain/usecases/PrendasDeFoto';
import { AgregarReciente, BorrarRecientes, GetRecientes, QuitarReciente } from '../../domain/usecases/Recientes';
import { ReconocerCalzado } from '../../domain/usecases/ReconocerCalzado';
import { OrientacionDelCalzado } from '../../domain/usecases/OrientacionDelCalzado';
import { OrientarFoto } from '../../domain/usecases/OrientarFoto';
import { RemoveGarmentBackground } from '../../domain/usecases/RemoveGarmentBackground';
import { SetProfilePhoto } from '../../domain/usecases/SetProfilePhoto';
import { SetAccesoriosEnOutfits } from '../../domain/usecases/SetAccesoriosEnOutfits';
import { SetSeasonPreference } from '../../domain/usecases/SetSeasonPreference';
import { SetThemeMode } from '../../domain/usecases/SetThemeMode';
import { SignIn } from '../../domain/usecases/SignIn';
import { SignOut } from '../../domain/usecases/SignOut';
import { SignUp } from '../../domain/usecases/SignUp';
import { SuggestOutfits } from '../../domain/usecases/SuggestOutfits';
import { RecordOutfitFeedback, RemoveOutfitFeedback } from '../../domain/usecases/OutfitFeedbackLog';
import { createCategoryDetector } from '../../data/ai/createCategoryDetector';
import { DetectGarmentCategory } from '../../domain/usecases/DetectGarmentCategory';
import { ToggleReferenteGuardado } from '../../domain/usecases/ToggleReferenteGuardado';
import {
  ArmarVersionReferente,
  GetCandidatasReferente,
  GetVersionesReferente,
  SePuedenElegirFotos,
  VolverALaOriginal,
} from '../../domain/usecases/VersionesReferente';
import { UpdateGarment } from '../../domain/usecases/UpdateGarment';
import { UpdateProfile } from '../../domain/usecases/UpdateProfile';
import { env } from '../config/env';

/**
 * Único lugar donde se decide QUÉ implementación se usa.
 * Para sumar otra fuente de datos: crear su repositorio y agregar un caso acá.
 */
const localPhotoStorage = createPhotoStorage(); // fotos en el teléfono (la de perfil siempre; las de prendas si no se usa Supabase)
const colorDetector = createColorDetector();
const categoryDetector = createCategoryDetector({
  apiKey: env.geminiApiKey,
  model: env.geminiModel,
  fallbackModel: env.geminiFallbackModel,
});

// Cuentas: sin URL o clave de Supabase la app abre igual, pero no se puede entrar.
const supabase = createSupabaseClient(env.supabaseUrl, env.supabaseAnonKey);
const authRepository: AuthRepository = supabase ? new SupabaseAuthRepository(supabase) : new UnconfiguredAuthRepository();

/** El dueño de los datos: cada prenda y cada perfil se guardan y se leen con el id de la cuenta con sesión. */
const currentUserId: CurrentUserId = async () => {
  const user = await authRepository.getSession();
  if (!user) throw new Error('No hay una sesión iniciada.');
  return user.id;
};

// Lo que queda en memoria de la cuenta con sesión y hay que olvidar al cerrarla.
const sessionCaches: SessionCache[] = [];

/** `esElDeLaCuenta`: si dice qué prendas existen de verdad. En los otros modos son de prueba o solo de este teléfono. */
function createGarmentStorage(): { repository: GarmentRepository; photos: PhotoStorage; esElDeLaCuenta?: boolean } {
  if (env.dataSource === 'supabase' && supabase) {
    const repository = new SupabaseGarmentRepository(supabase, currentUserId);
    sessionCaches.push(repository);
    return { repository, photos: new SupabasePhotoStorage(supabase, currentUserId), esElDeLaCuenta: true };
  }
  if (env.dataSource === 'api') return { repository: new ApiGarmentRepository(new HttpClient(env.apiUrl)), photos: localPhotoStorage };
  if (env.dataSource === 'sqlite') return { repository: createSqliteGarmentRepository(localPhotoStorage, currentUserId), photos: localPhotoStorage };
  return {
    repository: new InMemoryGarmentRepository(currentUserId, (ref) => localPhotoStorage.resolve(ref)),
    photos: localPhotoStorage,
  };
}

const { repository: garmentRepository, photos: photoStorage, esElDeLaCuenta = false } = createGarmentStorage();
const profileRepository = new AsyncStorageProfileRepository((ref) => localPhotoStorage.resolve(ref), currentUserId);
const referenteRepository = new AsyncStorageReferenteRepository(currentUserId);
const recientesRepository = new AsyncStorageRecientesRepository(currentUserId);
const themePreferenceRepository = new AsyncStorageThemePreferenceRepository();
const seasonPreferenceRepository = new AsyncStorageSeasonPreferenceRepository();
const accesoriosEnOutfitsRepository = new AsyncStorageAccesoriosEnOutfitsRepository();
const addGarment = new AddGarment(garmentRepository);
// Uno solo para toda la app: es el que pone en fila los pedidos a la IA.
const detectGarmentCategory = new DetectGarmentCategory(categoryDetector);
const savedOutfitRepository = new AsyncStorageSavedOutfitRepository(currentUserId);
const favoriteStylesRepository = new AsyncStorageFavoriteStylesRepository(currentUserId);
const setProfilePhoto = new SetProfilePhoto(profileRepository, localPhotoStorage);

/**
 * Los swipes del mazo por color se guardan en Supabase siempre que haya cliente, aunque las prendas estén en otro
 * lado (por eso los ids de prendas se guardan como texto). Sin Supabase el mazo funciona igual, sin aprender.
 */
function createOutfitFeedbackRepository(): OutfitFeedbackRepository {
  if (!supabase) return new DisabledOutfitFeedbackRepository();
  const repository = new SupabaseOutfitFeedbackRepository(supabase, currentUserId);
  sessionCaches.push(repository);
  return repository;
}
const outfitFeedbackRepository = createOutfitFeedbackRepository();

/** El buscador de referentes vive en Supabase (función `referentes` y sus tablas). */
function createReferenteCatalogRepository(): ReferenteCatalogRepository {
  if (!supabase) return new DisabledReferenteCatalogRepository();
  const repository = new SupabaseReferenteCatalogRepository(supabase, currentUserId);
  sessionCaches.push(repository);
  return repository;
}
const referenteCatalogRepository = createReferenteCatalogRepository();

/** La versión que cada cuenta arma de un referente con las fotos que elige. */
function createVersionesReferenteRepository(): VersionesReferenteRepository {
  if (!supabase) return new DisabledVersionesReferenteRepository();
  const repository = new SupabaseVersionesReferenteRepository(supabase, currentUserId);
  sessionCaches.push(repository);
  return repository;
}
const versionesReferenteRepository = createVersionesReferenteRepository();

/** Qué lleva puesto la persona en cada foto. En las que vienen con la app ya está en el proyecto: anda también sin Supabase. */
function createPrendasDeFotoRepository(): PrendasDeFotoRepository {
  if (!supabase) return new DisabledPrendasDeFotoRepository();
  const repository = new SupabasePrendasDeFotoRepository(supabase, currentUserId);
  sessionCaches.push(repository);
  return repository;
}
const prendasDeFotoRepository = createPrendasDeFotoRepository();
const getPrendasAnalizadas = new GetPrendasAnalizadas(prendasDeFotoRepository, PRENDAS_DE_FOTOS);

/** Las fotos que cada cuenta suma a las fichas de los referentes. */
function createFotosPropiasRepository(): FotosPropiasRepository {
  if (!supabase) return new DisabledFotosPropiasRepository();
  const repository = new SupabaseFotosPropiasRepository(supabase, currentUserId);
  sessionCaches.push(repository);
  return repository;
}
const fotosPropiasRepository = createFotosPropiasRepository();

const suggestOutfits = new SuggestOutfits(garmentRepository, outfitFeedbackRepository, undefined, savedOutfitRepository);

const editorDeFoto = createEditorDeFoto();

/** El modelo exacto de cada calzado. La función saca la foto del bucket de las prendas: sin ellas en Supabase no hay qué buscar. */
function createModeloDeCalzado(): { modelos: ModeloDeCalzadoRepository; copias: CopiaParaBuscar } {
  if (env.dataSource === 'supabase' && supabase) {
    return {
      modelos: new SupabaseModeloDeCalzadoRepository(supabase, currentUserId),
      copias: new SupabaseCopiaParaBuscar(supabase, currentUserId, editorDeFoto),
    };
  }
  const apagado = new DisabledModeloDeCalzadoRepository();
  return { modelos: apagado, copias: apagado };
}
const modeloDeCalzado = createModeloDeCalzado();

const completarDatosDePrendas = new CompletarDatosDePrendas(
  garmentRepository,
  detectGarmentCategory,
  new AsyncStorageFotosSinDetalleRepository(currentUserId),
  new AsyncStorageFotosSinDetalleRepository(currentUserId, 'fotosSinZona'),
);
const orientacionDelCalzado = new OrientacionDelCalzado(new AsyncStorageFotosSinDetalleRepository(currentUserId, 'calzadoAcomodado'));

export const container = {
  getGarments: new GetGarments(garmentRepository),
  getGarment: new GetGarment(garmentRepository),
  addGarment,
  addGarmentWithPhoto: new AddGarmentWithPhoto(addGarment, photoStorage, garmentRepository),
  updateGarment: new UpdateGarment(garmentRepository, photoStorage),
  deleteGarment: new DeleteGarment(garmentRepository, photoStorage),
  detectGarmentColor: new DetectGarmentColor(colorDetector),
  detectGarmentCategory,
  completarDatosDePrendas,
  sePuedeGuardarDetalle: new SePuedeGuardarDetalle(garmentRepository),
  orientarFoto: new OrientarFoto(editorDeFoto),
  orientacionDelCalzado,
  reconocerCalzado: new ReconocerCalzado(garmentRepository, modeloDeCalzado.modelos, modeloDeCalzado.copias),
  acomodarCalzado: new AcomodarCalzado(
    garmentRepository,
    detectGarmentCategory,
    editorDeFoto,
    photoStorage,
    orientacionDelCalzado,
    completarDatosDePrendas,
  ),
  removeGarmentBackground: new RemoveGarmentBackground(createBackgroundRemover(env.bgRemoverUrl)),
  detectorDeFondo: new DetectorDeFondoConMemoria(createDetectorDeFondo(), currentUserId),
  suggestOutfits,
  combinarPrenda: new CombinarPrenda(suggestOutfits),
  recordOutfitFeedback: new RecordOutfitFeedback(outfitFeedbackRepository),
  removeOutfitFeedback: new RemoveOutfitFeedback(outfitFeedbackRepository),
  newEventId: newUuid,
  getProfile: new GetProfile(profileRepository),
  updateProfile: new UpdateProfile(profileRepository),
  setProfilePhoto,
  getWardrobeStats: new GetWardrobeStats(garmentRepository),
  getStyleMatches: new GetStyleMatches(garmentRepository),
  getReferentes: new GetReferentes(referenteRepository),
  getArtistas: new GetArtistas(referenteRepository),
  getReferentesGuardados: new GetReferentesGuardados(referenteRepository),
  toggleReferenteGuardado: new ToggleReferenteGuardado(referenteRepository),
  buscarReferentes: new BuscarReferentes(referenteCatalogRepository),
  getRecientes: new GetRecientes(recientesRepository),
  agregarReciente: new AgregarReciente(recientesRepository),
  quitarReciente: new QuitarReciente(recientesRepository),
  borrarRecientes: new BorrarRecientes(recientesRepository),
  getFichaReferente: new GetFichaReferente(referenteCatalogRepository),
  getLooksReferente: new GetLooksReferente(referenteCatalogRepository),
  ocultarLook: new OcultarLook(referenteCatalogRepository),
  getFotosPropias: new GetFotosPropias(fotosPropiasRepository),
  agregarFotoPropia: new AgregarFotoPropia(fotosPropiasRepository),
  quitarFotoPropia: new QuitarFotoPropia(fotosPropiasRepository),
  getVersionesReferente: new GetVersionesReferente(versionesReferenteRepository),
  sePuedenElegirFotos: new SePuedenElegirFotos(versionesReferenteRepository),
  getCandidatasReferente: new GetCandidatasReferente(versionesReferenteRepository, referenteCatalogRepository),
  armarVersionReferente: new ArmarVersionReferente(versionesReferenteRepository),
  volverALaOriginal: new VolverALaOriginal(versionesReferenteRepository),
  getPrendasAnalizadas,
  mirarPrendasDeFoto: new MirarPrendasDeFoto(prendasDeFotoRepository, getPrendasAnalizadas),
  getMisReferentes: new GetMisReferentes(referenteCatalogRepository),
  agregarReferente: new AgregarReferente(referenteCatalogRepository),
  quitarReferente: new QuitarReferente(referenteCatalogRepository),
  getThemeMode: new GetThemeMode(themePreferenceRepository),
  setThemeMode: new SetThemeMode(themePreferenceRepository),
  getSeasonPreference: new GetSeasonPreference(seasonPreferenceRepository),
  setSeasonPreference: new SetSeasonPreference(seasonPreferenceRepository),
  getAccesoriosEnOutfits: new GetAccesoriosEnOutfits(accesoriosEnOutfitsRepository),
  setAccesoriosEnOutfits: new SetAccesoriosEnOutfits(accesoriosEnOutfitsRepository),
  gestoDelMazo: new GestoDelMazo(new AsyncStorageGestoDelMazoRepository()),
  authConfigured: supabase !== null,
  signUp: new SignUp(authRepository),
  signIn: new SignIn(authRepository),
  signOut: new SignOut(authRepository),
  getSession: new GetSession(authRepository),
  clearSessionData: new ClearSessionData(sessionCaches),
  getSavedOutfits: new GetSavedOutfits(savedOutfitRepository),
  toggleSavedOutfit: new ToggleSavedOutfit(savedOutfitRepository),
  guardarOutfitPropio: new GuardarOutfitPropio(savedOutfitRepository, newUuid),
  limpiarGuardados: new LimpiarGuardados(savedOutfitRepository, garmentRepository, currentUserId, esElDeLaCuenta),
  getFavoriteStyles: new GetFavoriteStyles(favoriteStylesRepository),
  setFavoriteStyles: new SetFavoriteStyles(favoriteStylesRepository),
  deleteAccount: new DeleteAccount(authRepository, new AsyncStorageAccountLocalData(currentUserId, () => setProfilePhoto.execute(null))),
};